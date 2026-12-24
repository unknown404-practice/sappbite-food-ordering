import { createHash, randomBytes } from 'node:crypto';
import type {
  AdminOrderListQuery,
  CreateOrderRequest,
  DeliveryAddress,
  OrderDto,
  OrderListData,
  OrderListQuery,
} from '@sappbite/contracts';
import { Types } from 'mongoose';
import { escapeRegex } from '../../lib/validation.js';
import { AppError } from '../../middleware/error-handler.js';
import { CartModel, OrderModel } from '../../models/index.js';
import { toOrderDto, type DeliveryAddressSnapshot } from '../../models/order.model.js';
import { calculateAuthoritativeOrderPricing } from './pricing.service.js';

function isMongoDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function generateOrderNumber(now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const suffix = randomBytes(4).toString('hex').toUpperCase();
  return `SB-${yyyy}${mm}${dd}-${suffix}`;
}

function buildDeliveryAddressSnapshot(address: DeliveryAddress): DeliveryAddressSnapshot {
  return {
    recipientName: address.recipientName,
    email: address.email,
    phone: address.phone,
    addressLine1: address.addressLine1,
    ...(address.addressLine2 !== undefined ? { addressLine2: address.addressLine2 } : {}),
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
    ...(address.instructions !== undefined ? { instructions: address.instructions } : {}),
  };
}

function computeOrderRequestHash(address: DeliveryAddressSnapshot): string {
  const canonical = JSON.stringify({
    recipientName: address.recipientName,
    email: address.email,
    phone: address.phone,
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2 ?? null,
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
    instructions: address.instructions ?? null,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

function parseDateBound(value: string, bound: 'start' | 'end'): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}${bound === 'start' ? 'T00:00:00.000Z' : 'T23:59:59.999Z'}`);
  }
  return new Date(value);
}

export interface CreateOrderResult {
  order: OrderDto;
  created: boolean;
}

export async function createOrderFromCart(
  userId: string,
  input: CreateOrderRequest,
  idempotencyKey?: string,
): Promise<CreateOrderResult> {
  const userObjectId = new Types.ObjectId(userId);
  const deliverySnapshot = buildDeliveryAddressSnapshot(input.deliveryAddress);
  const requestHash = computeOrderRequestHash(deliverySnapshot);

  // Check idempotency BEFORE checking cart so retries after cart-clear still replay cleanly
  if (idempotencyKey !== undefined) {
    const existing = await OrderModel.findOne({ userId: userObjectId, idempotencyKey })
      .lean()
      .exec();
    if (existing) {
      if (existing.idempotencyRequestHash !== requestHash) {
        throw new AppError(
          409,
          'IDEMPOTENCY_KEY_CONFLICT',
          'This Idempotency-Key was already used with different delivery details.',
        );
      }
      return { order: toOrderDto(existing), created: false };
    }
  }

  const cart = await CartModel.findOne({ userId: userObjectId }).exec();
  if (!cart || cart.items.length === 0) {
    throw new AppError(400, 'CART_EMPTY', 'Your cart is empty. Add items before placing an order.');
  }

  const calculated = await calculateAuthoritativeOrderPricing(cart.items);
  const now = new Date();

  let savedOrder = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const order = new OrderModel({
        orderNumber: generateOrderNumber(now),
        userId: userObjectId,
        items: calculated.items,
        deliveryAddress: deliverySnapshot,
        pricing: calculated.pricing,
        currency: calculated.currency,
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'NOT_STARTED',
        isPaymentSimulated: true,
        ...(idempotencyKey !== undefined
          ? { idempotencyKey, idempotencyRequestHash: requestHash }
          : {}),
        statusHistory: [
          {
            toStatus: 'PENDING_PAYMENT',
            actorRole: 'customer',
            actorId: userObjectId,
            reason: 'Order created awaiting simulated payment',
            changedAt: now,
          },
        ],
      });
      savedOrder = await order.save();
      break;
    } catch (error) {
      if (!isMongoDuplicateKeyError(error)) {
        throw error;
      }

      if (idempotencyKey !== undefined) {
        const existing = await OrderModel.findOne({ userId: userObjectId, idempotencyKey })
          .lean()
          .exec();
        if (existing) {
          if (existing.idempotencyRequestHash !== requestHash) {
            throw new AppError(
              409,
              'IDEMPOTENCY_KEY_CONFLICT',
              'This Idempotency-Key was already used with different delivery details.',
            );
          }
          return { order: toOrderDto(existing), created: false };
        }
      }
      // Otherwise retry with a new orderNumber
    }
  }

  if (!savedOrder) {
    throw new AppError(500, 'ORDER_CREATION_FAILED', 'Unable to allocate a unique order number.');
  }

  // Clear the customer cart ONLY after the pending-payment order is safely persisted.
  await CartModel.updateOne(
    { userId: userObjectId },
    { $set: { items: [] }, $inc: { __v: 1 } },
  ).exec();

  return {
    order: toOrderDto(savedOrder),
    created: true,
  };
}

export async function listCustomerOrders(
  userId: string,
  query: OrderListQuery,
): Promise<OrderListData> {
  const filter: Record<string, unknown> = {
    userId: new Types.ObjectId(userId),
  };

  if (query.status !== undefined) {
    filter['orderStatus'] = query.status;
  }

  const skip = (query.page - 1) * query.pageSize;

  const [docs, totalItems] = await Promise.all([
    OrderModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .lean()
      .exec(),
    OrderModel.countDocuments(filter).exec(),
  ]);

  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);

  return {
    items: docs.map(toOrderDto),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1 && totalPages > 0,
    },
  };
}

export async function getCustomerOrderById(userId: string, orderId: string): Promise<OrderDto> {
  if (!Types.ObjectId.isValid(orderId)) {
    throw new AppError(400, 'INVALID_ORDER_ID', 'The provided order ID is not valid.');
  }

  const order = await OrderModel.findById(orderId).lean().exec();
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  if (order.userId.toString() !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this order.');
  }

  return toOrderDto(order);
}

export async function listAdminOrders(query: AdminOrderListQuery): Promise<OrderListData> {
  const filter: Record<string, unknown> = {};

  if (query.status !== undefined) {
    filter['orderStatus'] = query.status;
  }

  if (query.paymentStatus !== undefined) {
    filter['paymentStatus'] = query.paymentStatus;
  }

  if (query.search !== undefined) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter['$or'] = [
      { orderNumber: pattern },
      { 'deliveryAddress.recipientName': pattern },
      { 'deliveryAddress.email': pattern },
    ];
  }

  if (query.dateFrom !== undefined || query.dateTo !== undefined) {
    const createdAtFilter: Record<string, Date> = {};
    if (query.dateFrom !== undefined) {
      createdAtFilter['$gte'] = parseDateBound(query.dateFrom, 'start');
    }
    if (query.dateTo !== undefined) {
      createdAtFilter['$lte'] = parseDateBound(query.dateTo, 'end');
    }
    filter['createdAt'] = createdAtFilter;
  }

  const skip = (query.page - 1) * query.pageSize;

  const [docs, totalItems] = await Promise.all([
    OrderModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .lean()
      .exec(),
    OrderModel.countDocuments(filter).exec(),
  ]);

  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);

  return {
    items: docs.map(toOrderDto),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1 && totalPages > 0,
    },
  };
}

export async function getAdminOrderById(orderId: string): Promise<OrderDto> {
  if (!Types.ObjectId.isValid(orderId)) {
    throw new AppError(400, 'INVALID_ORDER_ID', 'The provided order ID is not valid.');
  }

  const order = await OrderModel.findById(orderId).lean().exec();
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  return toOrderDto(order);
}

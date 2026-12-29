import { createHash, randomBytes } from 'node:crypto';
import {
  getAllowedAdminOrderTransitions,
  type AdminOrderListQuery,
  type CreateOrderRequest,
  type DeliveryAddress,
  type OrderDto,
  type OrderListData,
  type OrderListQuery,
  type UpdateAdminOrderStatusRequest,
} from '@sappbite/contracts';
import { Types } from 'mongoose';
import { withOptionalTransaction } from '../../infrastructure/transactions.js';
import { escapeRegex, isMongoDuplicateKeyError } from '../../lib/validation.js';
import { AppError } from '../../middleware/error-handler.js';
import { CartModel, OrderModel } from '../../models/index.js';
import { toOrderDto, type DeliveryAddressSnapshot } from '../../models/order.model.js';
import { calculateAuthoritativeOrderPricing } from './pricing.service.js';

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

async function findIdempotentOrderResult(
  userObjectId: Types.ObjectId,
  idempotencyKey: string,
  requestHash: string,
): Promise<CreateOrderResult | null> {
  const existing = await OrderModel.findOne({ userId: userObjectId, idempotencyKey }).lean().exec();
  if (!existing) {
    return null;
  }
  if (existing.idempotencyRequestHash !== requestHash) {
    throw new AppError(
      409,
      'IDEMPOTENCY_KEY_CONFLICT',
      'This Idempotency-Key was already used with different delivery details.',
    );
  }
  return { order: toOrderDto(existing), created: false };
}

async function waitForConcurrentIdempotentOrder(
  userObjectId: Types.ObjectId,
  idempotencyKey: string,
  requestHash: string,
): Promise<CreateOrderResult | null> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const found = await findIdempotentOrderResult(userObjectId, idempotencyKey, requestHash);
    if (found) {
      return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return null;
}

async function restoreClaimedCartBestEffort(
  userObjectId: Types.ObjectId,
  items: readonly { foodId: Types.ObjectId; quantity: number }[],
): Promise<void> {
  await CartModel.updateOne(
    { userId: userObjectId, 'items.0': { $exists: false } },
    { $set: { items }, $inc: { __v: 1 } },
  )
    .exec()
    .catch(() => undefined);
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
    const existingResult = await findIdempotentOrderResult(
      userObjectId,
      idempotencyKey,
      requestHash,
    );
    if (existingResult) {
      return existingResult;
    }
  }

  const cart = await CartModel.findOne({ userId: userObjectId }).lean().exec();
  if (!cart || cart.items.length === 0) {
    if (idempotencyKey !== undefined) {
      const concurrentResult = await waitForConcurrentIdempotentOrder(
        userObjectId,
        idempotencyKey,
        requestHash,
      );
      if (concurrentResult) {
        return concurrentResult;
      }
    }
    throw new AppError(400, 'CART_EMPTY', 'Your cart is empty. Add items before placing an order.');
  }

  const calculated = await calculateAuthoritativeOrderPricing(cart.items);

  const claimFilter: Record<string, unknown> = {
    userId: userObjectId,
    'items.0': { $exists: true },
    ...(typeof cart.__v === 'number' ? { __v: cart.__v } : { items: cart.items }),
  };

  return withOptionalTransaction(async (session) => {
    // Atomically claim and clear the cart before/with persisting the order so concurrent
    // requests (even without an Idempotency-Key) cannot create duplicate orders.
    const claimedCart = await CartModel.findOneAndUpdate(
      claimFilter,
      { $set: { items: [] }, $inc: { __v: 1 } },
      { returnDocument: 'before', ...(session ? { session } : {}) },
    )
      .lean()
      .exec();

    if (!claimedCart) {
      if (idempotencyKey !== undefined) {
        const concurrentResult = await waitForConcurrentIdempotentOrder(
          userObjectId,
          idempotencyKey,
          requestHash,
        );
        if (concurrentResult) {
          return concurrentResult;
        }
      }

      const latestCart = await CartModel.findOne({ userId: userObjectId })
        .select('items')
        .lean()
        .exec();
      if (!latestCart || latestCart.items.length === 0) {
        throw new AppError(
          400,
          'CART_EMPTY',
          'Your cart is empty. Add items before placing an order.',
        );
      }
      throw new AppError(
        409,
        'CART_MODIFIED',
        'Your cart changed while placing your order. Please review your cart and try again.',
      );
    }

    const now = new Date();
    let savedOrder = null;

    try {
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
                reason: 'Order created awaiting payment',
                changedAt: now,
              },
            ],
          });
          savedOrder = await order.save(session ? { session } : undefined);
          break;
        } catch (error) {
          if (!isMongoDuplicateKeyError(error)) {
            throw error;
          }

          if (idempotencyKey !== undefined) {
            const existingResult = await findIdempotentOrderResult(
              userObjectId,
              idempotencyKey,
              requestHash,
            );
            if (existingResult) {
              return existingResult;
            }
          }
          // Otherwise retry with a new orderNumber
        }
      }
    } catch (error) {
      if (!session) {
        await restoreClaimedCartBestEffort(userObjectId, claimedCart.items);
      }
      throw error;
    }

    if (!savedOrder) {
      if (!session) {
        await restoreClaimedCartBestEffort(userObjectId, claimedCart.items);
      }
      throw new AppError(500, 'ORDER_CREATION_FAILED', 'Unable to allocate a unique order number.');
    }

    return {
      order: toOrderDto(savedOrder),
      created: true,
    };
  });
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
    items: docs.map((doc) => toOrderDto(doc)),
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
    items: docs.map((doc) => toOrderDto(doc, { includeAdminActorId: true })),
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

  return toOrderDto(order, { includeAdminActorId: true });
}

export async function updateAdminOrderStatus(
  adminId: string,
  orderId: string,
  input: UpdateAdminOrderStatusRequest,
): Promise<OrderDto> {
  if (!Types.ObjectId.isValid(orderId)) {
    throw new AppError(400, 'INVALID_ORDER_ID', 'The provided order ID is not valid.');
  }

  const existing = await OrderModel.findById(orderId).lean().exec();
  if (!existing) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  const allowed = getAllowedAdminOrderTransitions(existing.orderStatus, existing.paymentStatus);
  if (!allowed.includes(input.orderStatus)) {
    throw new AppError(
      409,
      'INVALID_ORDER_STATUS_TRANSITION',
      existing.orderStatus === 'PENDING_PAYMENT' && input.orderStatus !== 'CANCELLED'
        ? 'Fulfillment cannot start while payment is pending. Only the internal payment simulator may confirm an order.'
        : `Cannot transition order from ${existing.orderStatus} to ${input.orderStatus}.`,
    );
  }

  if (
    existing.orderStatus === 'PENDING_PAYMENT' &&
    input.orderStatus === 'CANCELLED' &&
    (existing.paymentStatus === 'SIMULATED_PENDING' ||
      existing.paymentStatus === 'SIMULATED_PROCESSING')
  ) {
    throw new AppError(
      409,
      'PAYMENT_SIMULATION_IN_PROGRESS',
      'Cannot cancel an order while a payment simulation is pending or processing.',
    );
  }

  const now = new Date();
  const updated = await OrderModel.findOneAndUpdate(
    {
      _id: existing._id,
      orderStatus: existing.orderStatus,
      paymentStatus: existing.paymentStatus,
    },
    {
      $set: { orderStatus: input.orderStatus },
      $push: {
        statusHistory: {
          fromStatus: existing.orderStatus,
          toStatus: input.orderStatus,
          actorRole: 'admin',
          actorId: new Types.ObjectId(adminId),
          reason:
            input.reason ??
            `Admin updated order status from ${existing.orderStatus} to ${input.orderStatus}`,
          changedAt: now,
        },
      },
    },
    { returnDocument: 'after' },
  )
    .lean()
    .exec();

  if (!updated) {
    throw new AppError(
      409,
      'ORDER_STATUS_CONFLICT',
      'Order status changed concurrently. Refresh and try again.',
    );
  }

  return toOrderDto(updated, { includeAdminActorId: true });
}

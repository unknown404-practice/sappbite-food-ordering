import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  SIMULATION_NOTICE,
  USER_ROLES,
  type OrderDto,
  type OrderStatus,
  type PaymentStatus,
  type UserRole,
} from '@sappbite/contracts';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface OrderItemSnapshot {
  foodId: Types.ObjectId;
  name: string;
  imageKey: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
}

export interface DeliveryAddressSnapshot {
  recipientName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  instructions?: string;
}

export interface OrderPricingSnapshot {
  subtotalPaise: number;
  deliveryFeePaise: number;
  taxPaise: number;
  discountPaise: number;
  totalPaise: number;
}

export interface OrderStatusHistoryEntry {
  fromStatus?: OrderStatus;
  toStatus: OrderStatus;
  actorRole: UserRole | 'system';
  actorId?: Types.ObjectId;
  reason?: string;
  changedAt: Date;
}

export interface OrderDocument {
  orderNumber: string;
  userId: Types.ObjectId;
  items: OrderItemSnapshot[];
  deliveryAddress: DeliveryAddressSnapshot;
  pricing: OrderPricingSnapshot;
  currency: 'INR';
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  latestPaymentAttemptId?: Types.ObjectId;
  isPaymentSimulated: true;
  idempotencyKey?: string;
  idempotencyRequestHash?: string;
  statusHistory: OrderStatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

export type HydratedOrder = HydratedDocument<OrderDocument>;
export type OrderDtoSource = OrderDocument & { _id: Types.ObjectId };

const intNonNegative = {
  type: Number,
  required: true,
  min: 0,
  validate: {
    validator: Number.isInteger,
    message: 'Monetary amount must be a non-negative integer in paise.',
  },
};

const orderItemSnapshotSchema = new Schema<OrderItemSnapshot>(
  {
    foodId: { type: Schema.Types.ObjectId, ref: 'Food', required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    imageKey: { type: String, required: true, trim: true, maxlength: 255 },
    unitPricePaise: { ...intNonNegative, min: 1 },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      max: 50,
      validate: { validator: Number.isInteger, message: 'Quantity must be an integer.' },
    },
    lineTotalPaise: { ...intNonNegative, min: 1 },
  },
  { _id: false },
);

const deliveryAddressSnapshotSchema = new Schema<DeliveryAddressSnapshot>(
  {
    recipientName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, maxlength: 254 },
    phone: { type: String, required: true, trim: true, maxlength: 24 },
    addressLine1: { type: String, required: true, trim: true, maxlength: 200 },
    addressLine2: { type: String, trim: true, maxlength: 200 },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    state: { type: String, required: true, trim: true, maxlength: 100 },
    postalCode: { type: String, required: true, trim: true, maxlength: 20 },
    instructions: { type: String, trim: true, maxlength: 300 },
  },
  { _id: false },
);

const orderPricingSnapshotSchema = new Schema<OrderPricingSnapshot>(
  {
    subtotalPaise: intNonNegative,
    deliveryFeePaise: intNonNegative,
    taxPaise: intNonNegative,
    discountPaise: intNonNegative,
    totalPaise: { ...intNonNegative, min: 1 },
  },
  { _id: false },
);

const orderStatusHistorySchema = new Schema<OrderStatusHistoryEntry>(
  {
    fromStatus: { type: String, enum: ORDER_STATUSES },
    toStatus: { type: String, required: true, enum: ORDER_STATUSES },
    actorRole: { type: String, required: true, enum: [...USER_ROLES, 'system'] },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    reason: { type: String, trim: true, maxlength: 240 },
    changedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const orderSchema = new Schema<OrderDocument>(
  {
    orderNumber: { type: String, required: true, unique: true, trim: true, maxlength: 40 },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    items: {
      type: [orderItemSnapshotSchema],
      required: true,
      validate: {
        validator: (items: OrderItemSnapshot[]) => items.length >= 1 && items.length <= 50,
        message: 'Order must contain between 1 and 50 items.',
      },
    },
    deliveryAddress: { type: deliveryAddressSnapshotSchema, required: true },
    pricing: { type: orderPricingSnapshotSchema, required: true },
    currency: { type: String, required: true, enum: ['INR'], default: 'INR', immutable: true },
    orderStatus: {
      type: String,
      required: true,
      enum: ORDER_STATUSES,
      default: 'PENDING_PAYMENT',
    },
    paymentStatus: {
      type: String,
      required: true,
      enum: PAYMENT_STATUSES,
      default: 'NOT_STARTED',
    },
    latestPaymentAttemptId: { type: Schema.Types.ObjectId, ref: 'PaymentAttempt' },
    isPaymentSimulated: {
      type: Boolean,
      required: true,
      default: true,
      immutable: true,
      validate: {
        validator: (value: boolean) => value === true,
        message: 'isPaymentSimulated must always be true.',
      },
    },
    idempotencyKey: { type: String, trim: true, maxlength: 128 },
    idempotencyRequestHash: { type: String, trim: true, maxlength: 64 },
    statusHistory: {
      type: [orderStatusHistorySchema],
      default: [],
      validate: {
        validator: (entries: OrderStatusHistoryEntry[]) => entries.length <= 50,
        message: 'statusHistory cannot exceed 50 entries.',
      },
    },
  },
  { timestamps: true },
);

orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, createdAt: -1 });
orderSchema.index({ 'items.foodId': 1 });
orderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);

export interface ToOrderDtoOptions {
  includeAdminActorId?: boolean;
}

export function toOrderDto(order: OrderDtoSource, options?: ToOrderDtoOptions): OrderDto {
  const includeAdminActorId = options?.includeAdminActorId === true;
  return {
    id: order._id.toString(),
    orderNumber: order.orderNumber,
    userId: order.userId.toString(),
    items: order.items.map((item) => ({
      foodId: item.foodId.toString(),
      name: item.name,
      imageKey: item.imageKey,
      unitPricePaise: item.unitPricePaise,
      quantity: item.quantity,
      lineTotalPaise: item.lineTotalPaise,
    })),
    deliveryAddress: {
      recipientName: order.deliveryAddress.recipientName,
      email: order.deliveryAddress.email,
      phone: order.deliveryAddress.phone,
      addressLine1: order.deliveryAddress.addressLine1,
      ...(order.deliveryAddress.addressLine2 !== undefined
        ? { addressLine2: order.deliveryAddress.addressLine2 }
        : {}),
      city: order.deliveryAddress.city,
      state: order.deliveryAddress.state,
      postalCode: order.deliveryAddress.postalCode,
      ...(order.deliveryAddress.instructions !== undefined
        ? { instructions: order.deliveryAddress.instructions }
        : {}),
    },
    pricing: {
      subtotalPaise: order.pricing.subtotalPaise,
      deliveryFeePaise: order.pricing.deliveryFeePaise,
      taxPaise: order.pricing.taxPaise,
      discountPaise: order.pricing.discountPaise,
      totalPaise: order.pricing.totalPaise,
      currency: order.currency,
    },
    currency: order.currency,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    ...(order.latestPaymentAttemptId !== undefined
      ? { latestPaymentAttemptId: order.latestPaymentAttemptId.toString() }
      : {}),
    isPaymentSimulated: order.isPaymentSimulated,
    paymentNotice: SIMULATION_NOTICE,
    statusHistory: order.statusHistory.map((entry) => ({
      ...(entry.fromStatus !== undefined ? { fromStatus: entry.fromStatus } : {}),
      toStatus: entry.toStatus,
      actorRole: entry.actorRole,
      ...(entry.actorId !== undefined && (entry.actorRole !== 'admin' || includeAdminActorId)
        ? { actorId: entry.actorId.toString() }
        : {}),
      ...(entry.reason !== undefined ? { reason: entry.reason } : {}),
      changedAt: entry.changedAt.toISOString(),
    })),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

export const OrderModel = model<OrderDocument>('Order', orderSchema);

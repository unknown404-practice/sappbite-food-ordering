import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  USER_ROLES,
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
  statusHistory: OrderStatusHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

export type HydratedOrder = HydratedDocument<OrderDocument>;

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

export const OrderModel = model<OrderDocument>('Order', orderSchema);

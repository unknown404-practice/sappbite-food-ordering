import {
  PAYMENT_METHODS,
  PAYMENT_SCENARIOS,
  PAYMENT_STATUSES,
  SIMULATION_NOTICE,
  SIMULATION_PROVIDER,
  SIMULATOR_VERSION,
  type PaymentAttemptDto,
  type PaymentMethod,
  type PaymentScenario,
  type PaymentStatus,
} from '@sappbite/contracts';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface PaymentAttemptDocument {
  attemptReference: string;
  orderId: Types.ObjectId;
  userId: Types.ObjectId;
  amountPaise: number;
  currency: 'INR';
  method: PaymentMethod;
  scenario: PaymentScenario;
  status: PaymentStatus;
  provider: typeof SIMULATION_PROVIDER;
  isSimulated: true;
  idempotencyKey: string;
  simulatorVersion: string;
  resolvedAt?: Date;
  metadata?: Map<string, string>;
  createdAt: Date;
  updatedAt: Date;
}

export type HydratedPaymentAttempt = HydratedDocument<PaymentAttemptDocument>;

const paymentAttemptSchema = new Schema<PaymentAttemptDocument>(
  {
    attemptReference: { type: String, required: true, unique: true, trim: true, maxlength: 64 },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'amountPaise must be a positive integer.',
      },
    },
    currency: { type: String, required: true, enum: ['INR'], default: 'INR', immutable: true },
    method: { type: String, required: true, enum: PAYMENT_METHODS },
    scenario: { type: String, required: true, enum: PAYMENT_SCENARIOS },
    status: { type: String, required: true, enum: PAYMENT_STATUSES, index: true },
    provider: {
      type: String,
      required: true,
      enum: [SIMULATION_PROVIDER],
      default: SIMULATION_PROVIDER,
      immutable: true,
    },
    isSimulated: {
      type: Boolean,
      required: true,
      default: true,
      immutable: true,
      validate: {
        validator: (value: boolean) => value === true,
        message: 'isSimulated must always be true.',
      },
    },
    idempotencyKey: { type: String, required: true, trim: true, minlength: 8, maxlength: 128 },
    simulatorVersion: { type: String, required: true, default: SIMULATOR_VERSION, maxlength: 32 },
    resolvedAt: { type: Date },
    metadata: { type: Map, of: String },
  },
  { timestamps: true },
);

paymentAttemptSchema.index({ userId: 1, orderId: 1, idempotencyKey: 1 }, { unique: true });
paymentAttemptSchema.index({ orderId: 1, createdAt: -1 });

export type PaymentAttemptDtoSource = PaymentAttemptDocument & { _id: Types.ObjectId };

export function toPaymentAttemptDto(attempt: PaymentAttemptDtoSource): PaymentAttemptDto {
  return {
    id: attempt._id.toString(),
    attemptReference: attempt.attemptReference,
    orderId: attempt.orderId.toString(),
    userId: attempt.userId.toString(),
    amountPaise: attempt.amountPaise,
    currency: attempt.currency,
    method: attempt.method,
    scenario: attempt.scenario,
    status: attempt.status,
    provider: attempt.provider,
    isSimulated: attempt.isSimulated,
    paymentNotice: SIMULATION_NOTICE,
    simulatorVersion: attempt.simulatorVersion,
    ...(attempt.resolvedAt !== undefined ? { resolvedAt: attempt.resolvedAt.toISOString() } : {}),
    createdAt: attempt.createdAt.toISOString(),
    updatedAt: attempt.updatedAt.toISOString(),
  };
}

export const PaymentAttemptModel = model<PaymentAttemptDocument>(
  'PaymentAttempt',
  paymentAttemptSchema,
);

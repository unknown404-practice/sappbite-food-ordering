import {
  PAYMENT_STATUSES,
  type PaymentSimulationEventDto,
  type PaymentStatus,
} from '@sappbite/contracts';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface PaymentSimulationEventDocument {
  eventKey: string;
  attemptId: Types.ObjectId;
  orderId: Types.ObjectId;
  eventType: string;
  previousStatus: PaymentStatus;
  nextStatus: PaymentStatus;
  result: string;
  diagnosticMessage: string;
  occurredAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type HydratedPaymentSimulationEvent = HydratedDocument<PaymentSimulationEventDocument>;

const paymentSimulationEventSchema = new Schema<PaymentSimulationEventDocument>(
  {
    eventKey: { type: String, required: true, unique: true, trim: true, maxlength: 128 },
    attemptId: {
      type: Schema.Types.ObjectId,
      ref: 'PaymentAttempt',
      required: true,
    },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    eventType: { type: String, required: true, trim: true, maxlength: 64 },
    previousStatus: { type: String, required: true, enum: PAYMENT_STATUSES },
    nextStatus: { type: String, required: true, enum: PAYMENT_STATUSES },
    result: { type: String, required: true, trim: true, maxlength: 64 },
    diagnosticMessage: { type: String, required: true, trim: true, maxlength: 300 },
    occurredAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true },
);

paymentSimulationEventSchema.index({ orderId: 1, occurredAt: -1 });
paymentSimulationEventSchema.index({ attemptId: 1, occurredAt: -1 });

export type PaymentSimulationEventDtoSource = PaymentSimulationEventDocument & {
  _id: Types.ObjectId;
};

export function toPaymentSimulationEventDto(
  event: PaymentSimulationEventDtoSource,
): PaymentSimulationEventDto {
  return {
    id: event._id.toString(),
    eventKey: event.eventKey,
    attemptId: event.attemptId.toString(),
    orderId: event.orderId.toString(),
    eventType: event.eventType,
    previousStatus: event.previousStatus,
    nextStatus: event.nextStatus,
    result: event.result,
    diagnosticMessage: event.diagnosticMessage,
    occurredAt: event.occurredAt.toISOString(),
    isSimulated: true,
  };
}

export const PaymentSimulationEventModel = model<PaymentSimulationEventDocument>(
  'PaymentSimulationEvent',
  paymentSimulationEventSchema,
);

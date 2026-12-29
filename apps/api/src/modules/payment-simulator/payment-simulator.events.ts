import type { PaymentSimulationEventDto, PaymentStatus } from '@sappbite/contracts';
import type { ClientSession, Types } from 'mongoose';
import { PaymentSimulationEventModel } from '../../models/index.js';
import { toPaymentSimulationEventDto } from '../../models/payment-simulation-event.model.js';

function isMongoDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export interface RecordSimulationEventInput {
  eventKey: string;
  attemptId: Types.ObjectId;
  orderId: Types.ObjectId;
  eventType: string;
  previousStatus: PaymentStatus;
  nextStatus: PaymentStatus;
  result: string;
  diagnosticMessage: string;
  occurredAt?: Date;
  session?: ClientSession | undefined;
}

export async function recordSimulationEventIdempotently(
  input: RecordSimulationEventInput,
): Promise<PaymentSimulationEventDto> {
  try {
    const [created] = await PaymentSimulationEventModel.create(
      [
        {
          eventKey: input.eventKey,
          attemptId: input.attemptId,
          orderId: input.orderId,
          eventType: input.eventType,
          previousStatus: input.previousStatus,
          nextStatus: input.nextStatus,
          result: input.result,
          diagnosticMessage: input.diagnosticMessage,
          occurredAt: input.occurredAt ?? new Date(),
        },
      ],
      input.session ? { session: input.session } : undefined,
    );
    if (!created) {
      throw new Error('Failed to create simulation event.');
    }
    return toPaymentSimulationEventDto(created);
  } catch (error) {
    if (!isMongoDuplicateKeyError(error)) {
      throw error;
    }
    const existing = await PaymentSimulationEventModel.findOne({ eventKey: input.eventKey })
      .lean()
      .exec();
    if (!existing) {
      throw error;
    }
    return toPaymentSimulationEventDto(existing);
  }
}

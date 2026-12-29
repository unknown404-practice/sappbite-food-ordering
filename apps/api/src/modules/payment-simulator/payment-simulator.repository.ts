import {
  SIMULATION_PROVIDER,
  SIMULATOR_VERSION,
  type PaymentMethod,
  type PaymentScenario,
  type PaymentStatus,
} from '@sappbite/contracts';
import type { ClientSession, Types } from 'mongoose';
import {
  OrderModel,
  PaymentAttemptModel,
  PaymentSimulationEventModel,
} from '../../models/index.js';
import type { OrderDtoSource } from '../../models/order.model.js';
import type { PaymentAttemptDtoSource } from '../../models/payment-attempt.model.js';
import type { PaymentSimulationEventDtoSource } from '../../models/payment-simulation-event.model.js';

export async function findAttemptByIdempotency(
  userId: Types.ObjectId,
  orderId: Types.ObjectId,
  idempotencyKey: string,
): Promise<PaymentAttemptDtoSource | null> {
  return PaymentAttemptModel.findOne({ userId, orderId, idempotencyKey }).lean().exec();
}

export async function findAttemptById(
  attemptId: Types.ObjectId,
): Promise<PaymentAttemptDtoSource | null> {
  return PaymentAttemptModel.findById(attemptId).lean().exec();
}

export async function listAttemptsByOrderId(
  orderId: Types.ObjectId,
): Promise<PaymentAttemptDtoSource[]> {
  return PaymentAttemptModel.find({ orderId }).sort({ createdAt: -1, _id: -1 }).lean().exec();
}

export async function listEventsByOrderId(
  orderId: Types.ObjectId,
): Promise<PaymentSimulationEventDtoSource[]> {
  return PaymentSimulationEventModel.find({ orderId })
    .sort({ occurredAt: -1, _id: -1 })
    .lean()
    .exec();
}

export async function listEventsByAttemptId(
  attemptId: Types.ObjectId,
): Promise<PaymentSimulationEventDtoSource[]> {
  return PaymentSimulationEventModel.find({ attemptId })
    .sort({ occurredAt: -1, _id: -1 })
    .lean()
    .exec();
}

export async function findOrderById(orderId: Types.ObjectId): Promise<OrderDtoSource | null> {
  return OrderModel.findById(orderId).lean().exec();
}

export async function claimOrderForSimulation(
  orderId: Types.ObjectId,
  userId: Types.ObjectId,
): Promise<OrderDtoSource | null> {
  return OrderModel.findOneAndUpdate(
    {
      _id: orderId,
      userId,
      orderStatus: 'PENDING_PAYMENT',
      paymentStatus: { $nin: ['SIMULATED_SUCCEEDED', 'SIMULATED_PROCESSING', 'SIMULATED_PENDING'] },
    },
    { $set: { paymentStatus: 'SIMULATED_PENDING' } },
    { returnDocument: 'before' },
  )
    .lean()
    .exec();
}

export async function restoreClaimedOrderPaymentStatus(
  orderId: Types.ObjectId,
  previousPaymentStatus: PaymentStatus,
): Promise<void> {
  await OrderModel.updateOne(
    { _id: orderId, orderStatus: 'PENDING_PAYMENT', paymentStatus: 'SIMULATED_PENDING' },
    { $set: { paymentStatus: previousPaymentStatus } },
  )
    .exec()
    .catch(() => undefined);
}

export async function createPendingAttempt(input: {
  attemptReference: string;
  orderId: Types.ObjectId;
  userId: Types.ObjectId;
  amountPaise: number;
  method: PaymentMethod;
  scenario: PaymentScenario;
  idempotencyKey: string;
}): Promise<PaymentAttemptDtoSource> {
  const created = await PaymentAttemptModel.create({
    attemptReference: input.attemptReference,
    orderId: input.orderId,
    userId: input.userId,
    amountPaise: input.amountPaise,
    currency: 'INR',
    method: input.method,
    scenario: input.scenario,
    status: 'SIMULATED_PENDING',
    provider: SIMULATION_PROVIDER,
    isSimulated: true,
    idempotencyKey: input.idempotencyKey,
    simulatorVersion: SIMULATOR_VERSION,
  });
  return created.toObject();
}

export async function deleteAttemptById(attemptId: Types.ObjectId): Promise<void> {
  await PaymentAttemptModel.deleteOne({ _id: attemptId })
    .exec()
    .catch(() => undefined);
}

export async function transitionAttemptStatus(input: {
  attemptId: Types.ObjectId;
  fromStatus: PaymentStatus;
  toStatus: PaymentStatus;
  resolvedAt?: Date;
  unsetResolvedAt?: boolean;
  session?: ClientSession | undefined;
}): Promise<PaymentAttemptDtoSource | null> {
  const update: Record<string, unknown> = {
    $set: {
      status: input.toStatus,
      ...(input.resolvedAt !== undefined ? { resolvedAt: input.resolvedAt } : {}),
    },
    ...(input.unsetResolvedAt ? { $unset: { resolvedAt: 1 } } : {}),
  };
  return PaymentAttemptModel.findOneAndUpdate(
    { _id: input.attemptId, status: input.fromStatus },
    update,
    { returnDocument: 'after', ...(input.session ? { session: input.session } : {}) },
  )
    .lean()
    .exec();
}

export async function updateOrderAfterSimulation(input: {
  orderId: Types.ObjectId;
  attemptId: Types.ObjectId;
  expectedPaymentStatus?: PaymentStatus;
  paymentStatus: PaymentStatus;
  confirmOrder: boolean;
  actorRole: 'system' | 'admin';
  actorId?: Types.ObjectId;
  reason: string;
  changedAt: Date;
  session?: ClientSession | undefined;
}): Promise<OrderDtoSource | null> {
  const filter: Record<string, unknown> = {
    _id: input.orderId,
    orderStatus: 'PENDING_PAYMENT',
    ...(input.expectedPaymentStatus !== undefined
      ? { paymentStatus: input.expectedPaymentStatus }
      : {}),
  };

  if (input.confirmOrder) {
    return OrderModel.findOneAndUpdate(
      filter,
      {
        $set: {
          orderStatus: 'CONFIRMED',
          paymentStatus: input.paymentStatus,
          latestPaymentAttemptId: input.attemptId,
        },
        $push: {
          statusHistory: {
            fromStatus: 'PENDING_PAYMENT',
            toStatus: 'CONFIRMED',
            actorRole: input.actorRole,
            ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
            reason: input.reason,
            changedAt: input.changedAt,
          },
        },
      },
      { returnDocument: 'after', ...(input.session ? { session: input.session } : {}) },
    )
      .lean()
      .exec();
  }

  return OrderModel.findOneAndUpdate(
    filter,
    {
      $set: {
        paymentStatus: input.paymentStatus,
        latestPaymentAttemptId: input.attemptId,
      },
    },
    { returnDocument: 'after', ...(input.session ? { session: input.session } : {}) },
  )
    .lean()
    .exec();
}

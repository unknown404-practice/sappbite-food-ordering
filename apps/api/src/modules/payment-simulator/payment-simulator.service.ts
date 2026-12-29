import { randomBytes } from 'node:crypto';
import {
  SIMULATION_NOTICE,
  SIMULATION_PROVIDER,
  type OrderPaymentHistoryData,
  type PaymentAttemptDto,
  type PaymentSimulationResultDto,
  type UserRole,
} from '@sappbite/contracts';
import { Types } from 'mongoose';
import { withOptionalTransaction } from '../../infrastructure/transactions.js';
import { isMongoDuplicateKeyError, parseWithSchema } from '../../lib/validation.js';
import { AppError } from '../../middleware/error-handler.js';
import { toOrderDto } from '../../models/order.model.js';
import { toPaymentAttemptDto } from '../../models/payment-attempt.model.js';
import { toPaymentSimulationEventDto } from '../../models/payment-simulation-event.model.js';
import { recordSimulationEventIdempotently } from './payment-simulator.events.js';
import {
  claimOrderForSimulation,
  createPendingAttempt,
  deleteAttemptById,
  findAttemptById,
  findAttemptByIdempotency,
  findOrderById,
  listAttemptsByOrderId,
  listEventsByAttemptId,
  listEventsByOrderId,
  restoreClaimedOrderPaymentStatus,
  transitionAttemptStatus,
  updateOrderAfterSimulation,
} from './payment-simulator.repository.js';
import { objectIdSchema } from './payment-simulator.schema.js';
import {
  DEFAULT_PAYMENT_SIMULATOR_CONFIG,
  resolveScenarioTransition,
  type ExecuteSimulationInput,
  type ExecuteSimulationServiceResult,
  type PaymentSimulatorConfig,
} from './payment-simulator.types.js';

function generateAttemptReference(now = new Date()): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const suffix = randomBytes(5).toString('hex').toUpperCase();
  return `SIM-${yyyy}${mm}${dd}-${suffix}`;
}

async function buildIdempotentResult(
  attempt: NonNullable<Awaited<ReturnType<typeof findAttemptByIdempotency>>>,
): Promise<PaymentSimulationResultDto> {
  const [order, existingEvents] = await Promise.all([
    findOrderById(attempt.orderId),
    listEventsByAttemptId(attempt._id),
  ]);
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  let events = existingEvents.map(toPaymentSimulationEventDto);
  if (
    events.length === 0 &&
    attempt.status !== 'SIMULATED_PENDING' &&
    attempt.status !== 'NOT_STARTED'
  ) {
    const statusToFallbackScenario: Record<
      Exclude<typeof attempt.status, 'SIMULATED_PENDING' | 'NOT_STARTED'>,
      'APPROVE' | 'DECLINE' | 'CANCEL' | 'TIMEOUT' | 'PROCESSING'
    > = {
      SIMULATED_SUCCEEDED: 'APPROVE',
      SIMULATED_FAILED: 'DECLINE',
      SIMULATED_CANCELLED: 'CANCEL',
      SIMULATED_TIMEOUT: 'TIMEOUT',
      SIMULATED_PROCESSING: 'PROCESSING',
    };
    const transition = resolveScenarioTransition(statusToFallbackScenario[attempt.status]);
    const backfilledEvent = await recordSimulationEventIdempotently({
      eventKey: `evt_${attempt.attemptReference}_${attempt.status}`,
      attemptId: attempt._id,
      orderId: attempt.orderId,
      eventType: transition.eventType,
      previousStatus: 'SIMULATED_PENDING',
      nextStatus: attempt.status,
      result: transition.resultCode,
      diagnosticMessage: transition.diagnosticMessage,
      occurredAt: attempt.resolvedAt ?? attempt.updatedAt,
    });
    events = [backfilledEvent];
  }

  return {
    attempt: toPaymentAttemptDto(attempt),
    order: toOrderDto(order),
    events,
    isSimulated: true,
    provider: SIMULATION_PROVIDER,
    paymentNotice: SIMULATION_NOTICE,
  };
}

async function waitForConcurrentIdempotentAttempt(
  userObjectId: Types.ObjectId,
  orderObjectId: Types.ObjectId,
  idempotencyKey: string,
  method: ExecuteSimulationInput['method'],
  effectiveScenario: NonNullable<ExecuteSimulationInput['scenario']>,
): Promise<ExecuteSimulationServiceResult | null> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const concurrentAttempt = await findAttemptByIdempotency(
      userObjectId,
      orderObjectId,
      idempotencyKey,
    );
    if (concurrentAttempt) {
      if (concurrentAttempt.method !== method || concurrentAttempt.scenario !== effectiveScenario) {
        throw new AppError(
          409,
          'IDEMPOTENCY_KEY_CONFLICT',
          'This idempotencyKey was already used with different simulation parameters.',
        );
      }
      if (concurrentAttempt.status !== 'SIMULATED_PENDING') {
        const result = await buildIdempotentResult(concurrentAttempt);
        if (result.events.length > 0) {
          return {
            result,
            created: false,
          };
        }
      }
    } else {
      const latestOrder = await findOrderById(orderObjectId);
      if (!latestOrder || latestOrder.paymentStatus !== 'SIMULATED_PENDING') {
        return null;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return null;
}

export async function executePaymentSimulation(
  userId: string,
  input: ExecuteSimulationInput,
  config: PaymentSimulatorConfig,
): Promise<ExecuteSimulationServiceResult> {
  if (!config.enabled) {
    throw new AppError(
      503,
      'PAYMENT_SIMULATOR_DISABLED',
      'The internal payment simulator is currently disabled.',
    );
  }

  if (!config.allowScenarioSelection && input.scenario !== undefined) {
    throw new AppError(
      403,
      'SCENARIO_SELECTION_DISABLED',
      'Client scenario selection is disabled by server configuration.',
    );
  }

  const effectiveScenario = config.allowScenarioSelection
    ? (input.scenario ?? config.defaultScenario)
    : config.defaultScenario;

  const userObjectId = new Types.ObjectId(userId);
  const orderObjectId = new Types.ObjectId(input.orderId);

  const existingAttempt = await findAttemptByIdempotency(
    userObjectId,
    orderObjectId,
    input.idempotencyKey,
  );
  if (existingAttempt) {
    if (existingAttempt.method !== input.method || existingAttempt.scenario !== effectiveScenario) {
      throw new AppError(
        409,
        'IDEMPOTENCY_KEY_CONFLICT',
        'This idempotencyKey was already used with different simulation parameters.',
      );
    }
    if (existingAttempt.status === 'SIMULATED_PENDING') {
      const concurrentResult = await waitForConcurrentIdempotentAttempt(
        userObjectId,
        orderObjectId,
        input.idempotencyKey,
        input.method,
        effectiveScenario,
      );
      if (concurrentResult) {
        return concurrentResult;
      }
      throw new AppError(
        409,
        'PAYMENT_SIMULATION_IN_PROGRESS',
        'A simulated payment attempt is already pending or processing for this order.',
      );
    }
    const result = await buildIdempotentResult(existingAttempt);
    if (result.events.length === 0) {
      const concurrentResult = await waitForConcurrentIdempotentAttempt(
        userObjectId,
        orderObjectId,
        input.idempotencyKey,
        input.method,
        effectiveScenario,
      );
      if (concurrentResult) {
        return concurrentResult;
      }
    }
    return {
      result,
      created: false,
    };
  }

  const order = await findOrderById(orderObjectId);
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }
  if (order.userId.toString() !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this order.');
  }
  if (order.orderStatus !== 'PENDING_PAYMENT' || order.paymentStatus === 'SIMULATED_SUCCEEDED') {
    const concurrentResult = await waitForConcurrentIdempotentAttempt(
      userObjectId,
      orderObjectId,
      input.idempotencyKey,
      input.method,
      effectiveScenario,
    );
    if (concurrentResult) {
      return concurrentResult;
    }
    throw new AppError(
      409,
      'ORDER_NOT_ELIGIBLE_FOR_PAYMENT',
      'This order is not eligible for payment simulation.',
    );
  }
  if (
    order.paymentStatus === 'SIMULATED_PROCESSING' ||
    order.paymentStatus === 'SIMULATED_PENDING'
  ) {
    const concurrentResult = await waitForConcurrentIdempotentAttempt(
      userObjectId,
      orderObjectId,
      input.idempotencyKey,
      input.method,
      effectiveScenario,
    );
    if (concurrentResult) {
      return concurrentResult;
    }
    throw new AppError(
      409,
      'PAYMENT_SIMULATION_IN_PROGRESS',
      'A simulated payment attempt is already pending or processing for this order.',
    );
  }

  const claimedOrder = await claimOrderForSimulation(orderObjectId, userObjectId);
  if (!claimedOrder) {
    const concurrentResult = await waitForConcurrentIdempotentAttempt(
      userObjectId,
      orderObjectId,
      input.idempotencyKey,
      input.method,
      effectiveScenario,
    );
    if (concurrentResult) {
      return concurrentResult;
    }

    const latestOrder = await findOrderById(orderObjectId);
    if (
      latestOrder &&
      (latestOrder.paymentStatus === 'SIMULATED_PROCESSING' ||
        latestOrder.paymentStatus === 'SIMULATED_PENDING')
    ) {
      throw new AppError(
        409,
        'PAYMENT_SIMULATION_IN_PROGRESS',
        'A simulated payment attempt is already pending or processing for this order.',
      );
    }
    throw new AppError(
      409,
      'ORDER_NOT_ELIGIBLE_FOR_PAYMENT',
      'This order is no longer eligible for payment simulation.',
    );
  }

  const previousPaymentStatus = claimedOrder.paymentStatus;
  let pendingAttempt: Awaited<ReturnType<typeof createPendingAttempt>> | null = null;

  try {
    for (let retry = 0; retry < 3; retry += 1) {
      try {
        pendingAttempt = await createPendingAttempt({
          attemptReference: generateAttemptReference(),
          orderId: orderObjectId,
          userId: userObjectId,
          amountPaise: claimedOrder.pricing.totalPaise,
          method: input.method,
          scenario: effectiveScenario,
          idempotencyKey: input.idempotencyKey,
        });
        break;
      } catch (error) {
        if (!isMongoDuplicateKeyError(error)) {
          throw error;
        }
        const duplicateAttempt = await findAttemptByIdempotency(
          userObjectId,
          orderObjectId,
          input.idempotencyKey,
        );
        if (duplicateAttempt) {
          await restoreClaimedOrderPaymentStatus(orderObjectId, previousPaymentStatus);
          if (
            duplicateAttempt.method !== input.method ||
            duplicateAttempt.scenario !== effectiveScenario
          ) {
            throw new AppError(
              409,
              'IDEMPOTENCY_KEY_CONFLICT',
              'This idempotencyKey was already used with different simulation parameters.',
            );
          }
          if (duplicateAttempt.status === 'SIMULATED_PENDING') {
            const concurrentResult = await waitForConcurrentIdempotentAttempt(
              userObjectId,
              orderObjectId,
              input.idempotencyKey,
              input.method,
              effectiveScenario,
            );
            if (concurrentResult) {
              return concurrentResult;
            }
            throw new AppError(
              409,
              'PAYMENT_SIMULATION_IN_PROGRESS',
              'A simulated payment attempt is already pending or processing for this order.',
            );
          }
          const duplicateResult = await buildIdempotentResult(duplicateAttempt);
          if (duplicateResult.events.length === 0) {
            const concurrentResult = await waitForConcurrentIdempotentAttempt(
              userObjectId,
              orderObjectId,
              input.idempotencyKey,
              input.method,
              effectiveScenario,
            );
            if (concurrentResult) {
              return concurrentResult;
            }
          }
          return {
            result: duplicateResult,
            created: false,
          };
        }
      }
    }
  } catch (error) {
    await restoreClaimedOrderPaymentStatus(orderObjectId, previousPaymentStatus);
    throw error;
  }

  if (!pendingAttempt) {
    await restoreClaimedOrderPaymentStatus(orderObjectId, previousPaymentStatus);
    throw new AppError(
      500,
      'SIMULATION_ATTEMPT_FAILED',
      'Unable to allocate a unique simulation attempt reference.',
    );
  }

  const now = new Date();
  const transition = resolveScenarioTransition(effectiveScenario);

  return withOptionalTransaction(async (session) => {
    const transitionedAttempt = await transitionAttemptStatus({
      attemptId: pendingAttempt._id,
      fromStatus: 'SIMULATED_PENDING',
      toStatus: transition.nextStatus,
      ...(transition.isTerminal ? { resolvedAt: now } : {}),
      session,
    });

    if (!transitionedAttempt) {
      if (!session) {
        await deleteAttemptById(pendingAttempt._id);
        await restoreClaimedOrderPaymentStatus(orderObjectId, previousPaymentStatus);
      }
      throw new AppError(
        409,
        'INVALID_SIMULATION_STATE_TRANSITION',
        'Unable to transition simulated payment attempt state.',
      );
    }

    const updatedOrder = await updateOrderAfterSimulation({
      orderId: orderObjectId,
      attemptId: transitionedAttempt._id,
      expectedPaymentStatus: 'SIMULATED_PENDING',
      paymentStatus: transition.nextStatus,
      confirmOrder: transition.confirmsOrder,
      actorRole: 'system',
      reason: transition.confirmsOrder
        ? `Payment succeeded (${transitionedAttempt.attemptReference})`
        : transition.diagnosticMessage,
      changedAt: now,
      session,
    });

    if (!updatedOrder) {
      if (!session) {
        await deleteAttemptById(transitionedAttempt._id);
        await restoreClaimedOrderPaymentStatus(orderObjectId, previousPaymentStatus);
      }
      throw new AppError(
        409,
        'ORDER_UPDATE_CONFLICT',
        'Unable to update order state after payment simulation.',
      );
    }

    const event = await recordSimulationEventIdempotently({
      eventKey: `evt_${transitionedAttempt.attemptReference}_${transition.nextStatus}`,
      attemptId: transitionedAttempt._id,
      orderId: orderObjectId,
      eventType: transition.eventType,
      previousStatus: 'SIMULATED_PENDING',
      nextStatus: transition.nextStatus,
      result: transition.resultCode,
      diagnosticMessage: transition.diagnosticMessage,
      occurredAt: now,
      session,
    });

    return {
      result: {
        attempt: toPaymentAttemptDto(transitionedAttempt),
        order: toOrderDto(updatedOrder),
        events: [event],
        isSimulated: true,
        provider: SIMULATION_PROVIDER,
        paymentNotice: SIMULATION_NOTICE,
      },
      created: true,
    };
  });
}

export async function getCustomerPaymentAttempt(
  userId: string,
  attemptId: string,
): Promise<PaymentAttemptDto> {
  const validAttemptId = parseWithSchema(
    objectIdSchema,
    attemptId,
    'Invalid payment attempt ID format.',
  );
  const attempt = await findAttemptById(new Types.ObjectId(validAttemptId));
  if (!attempt) {
    throw new AppError(404, 'PAYMENT_ATTEMPT_NOT_FOUND', 'Payment simulation attempt not found.');
  }
  if (attempt.userId.toString() !== userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this payment attempt.');
  }
  return toPaymentAttemptDto(attempt);
}

export async function getOrderPaymentHistory(
  orderId: string,
  requester: { userId: string; role: UserRole },
): Promise<OrderPaymentHistoryData> {
  const validOrderId = parseWithSchema(objectIdSchema, orderId, 'Invalid order ID format.');
  const orderObjectId = new Types.ObjectId(validOrderId);
  const order = await findOrderById(orderObjectId);
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }
  if (requester.role === 'customer' && order.userId.toString() !== requester.userId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this order.');
  }

  const [attempts, events] = await Promise.all([
    listAttemptsByOrderId(orderObjectId),
    listEventsByOrderId(orderObjectId),
  ]);

  return {
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    isPaymentSimulated: true,
    paymentNotice: SIMULATION_NOTICE,
    attempts: attempts.map(toPaymentAttemptDto),
    events: events.map(toPaymentSimulationEventDto),
  };
}

export async function resolveProcessingSimulation(
  adminId: string,
  attemptId: string,
  input: { outcome: 'APPROVE' | 'DECLINE' | 'CANCEL' | 'TIMEOUT'; reason?: string | undefined },
  config: PaymentSimulatorConfig = DEFAULT_PAYMENT_SIMULATOR_CONFIG,
): Promise<PaymentSimulationResultDto> {
  if (!config.enabled) {
    throw new AppError(
      503,
      'PAYMENT_SIMULATOR_DISABLED',
      'The internal payment simulator is currently disabled.',
    );
  }

  const validAttemptId = parseWithSchema(
    objectIdSchema,
    attemptId,
    'Invalid payment attempt ID format.',
  );
  const attemptObjectId = new Types.ObjectId(validAttemptId);
  const attempt = await findAttemptById(attemptObjectId);
  if (!attempt) {
    throw new AppError(404, 'PAYMENT_ATTEMPT_NOT_FOUND', 'Payment simulation attempt not found.');
  }
  if (attempt.status !== 'SIMULATED_PROCESSING') {
    throw new AppError(
      409,
      'PAYMENT_ATTEMPT_ALREADY_RESOLVED',
      'Only attempts in SIMULATED_PROCESSING status can be resolved.',
    );
  }

  const order = await findOrderById(attempt.orderId);
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }
  if (order.orderStatus !== 'PENDING_PAYMENT') {
    throw new AppError(
      409,
      'ORDER_NOT_ELIGIBLE_FOR_PAYMENT',
      'Order is no longer in PENDING_PAYMENT state.',
    );
  }
  if (order.paymentStatus !== 'SIMULATED_PROCESSING') {
    throw new AppError(
      409,
      'ORDER_NOT_ELIGIBLE_FOR_PAYMENT',
      'Order is no longer in SIMULATED_PROCESSING state.',
    );
  }

  const now = new Date();
  const transition = resolveScenarioTransition(input.outcome);

  const transitionedAttempt = await transitionAttemptStatus({
    attemptId: attempt._id,
    fromStatus: 'SIMULATED_PROCESSING',
    toStatus: transition.nextStatus,
    resolvedAt: now,
  });

  if (!transitionedAttempt) {
    throw new AppError(
      409,
      'PAYMENT_ATTEMPT_ALREADY_RESOLVED',
      'This payment simulation attempt has already been resolved.',
    );
  }

  const updatedOrder = await updateOrderAfterSimulation({
    orderId: attempt.orderId,
    attemptId: transitionedAttempt._id,
    expectedPaymentStatus: 'SIMULATED_PROCESSING',
    paymentStatus: transition.nextStatus,
    confirmOrder: transition.confirmsOrder,
    actorRole: 'admin',
    actorId: new Types.ObjectId(adminId),
    reason:
      input.reason ??
      `Admin resolved processing simulation (${transitionedAttempt.attemptReference}) as ${transition.nextStatus}`,
    changedAt: now,
  });

  if (!updatedOrder) {
    await transitionAttemptStatus({
      attemptId: transitionedAttempt._id,
      fromStatus: transition.nextStatus,
      toStatus: 'SIMULATED_PROCESSING',
      unsetResolvedAt: true,
    }).catch(() => undefined);
    throw new AppError(
      409,
      'ORDER_UPDATE_CONFLICT',
      'Unable to update order state after resolving simulation.',
    );
  }

  const reasonNote = input.reason ? ` Reason: ${input.reason}` : '';
  const event = await recordSimulationEventIdempotently({
    eventKey: `evt_${transitionedAttempt.attemptReference}_RESOLVE_${transition.nextStatus}`,
    attemptId: transitionedAttempt._id,
    orderId: attempt.orderId,
    eventType: `ADMIN_RESOLVED_${transition.eventType}`,
    previousStatus: 'SIMULATED_PROCESSING',
    nextStatus: transition.nextStatus,
    result: transition.resultCode,
    diagnosticMessage:
      `Admin resolved processing simulation to ${transition.nextStatus}.${reasonNote}`.slice(
        0,
        300,
      ),
    occurredAt: now,
  });

  return {
    attempt: toPaymentAttemptDto(transitionedAttempt),
    order: toOrderDto(updatedOrder, { includeAdminActorId: true }),
    events: [event],
    isSimulated: true,
    provider: SIMULATION_PROVIDER,
    paymentNotice: SIMULATION_NOTICE,
  };
}

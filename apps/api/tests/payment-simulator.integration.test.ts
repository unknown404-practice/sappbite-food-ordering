import {
  orderDetailResponseSchema,
  orderPaymentHistoryResponseSchema,
  paymentAttemptResponseSchema,
  paymentSimulationResponseSchema,
  SIMULATION_NOTICE,
  SIMULATION_PROVIDER,
} from '@sappbite/contracts';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/infrastructure/database.js';
import {
  CartModel,
  ensureModelIndexes,
  FoodModel,
  OrderModel,
  PaymentAttemptModel,
  PaymentSimulationEventModel,
  SessionModel,
  UserModel,
} from '../src/models/index.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedFoods } from '../src/seed/seed.js';

const VALID_DELIVERY_ADDRESS = {
  recipientName: 'Aarav Sharma',
  email: 'aarav@sappbite.test',
  phone: '+91 98765 43210',
  addressLine1: '42 MG Road, Indiranagar',
  city: 'Bengaluru',
  state: 'Karnataka',
  postalCode: '560038',
};

describe('Payment Simulator & Admin Fulfillment (/api/v1/payments/simulations, /api/v1/admin/orders)', () => {
  let mongoServer: MongoMemoryServer;
  const app = createApp({
    environment: 'test',
    authRateLimitMax: { register: 200, login: 200, refresh: 200, logout: 200 },
  });

  let customerAToken = '';
  let customerBToken = '';
  let adminToken = '';

  async function registerCustomer(email: string, name: string): Promise<string> {
    const res = await request(app).post('/api/v1/auth/register').send({
      name,
      email,
      password: 'Password123',
    });
    expect(res.status).toBe(201);
    return (res.body as { data: { accessToken: string } }).data.accessToken;
  }

  async function createAdminAndLogin(): Promise<string> {
    const passwordHash = await hashPassword('AdminPass123');
    await UserModel.create({
      name: 'Admin User',
      emailNormalized: 'admin@sappbite.test',
      passwordHash,
      role: 'admin',
      isActive: true,
    });

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@sappbite.test',
      password: 'AdminPass123',
    });
    expect(res.status).toBe(200);
    return (res.body as { data: { accessToken: string } }).data.accessToken;
  }

  async function createPendingOrderForCustomer(token: string): Promise<{
    id: string;
    totalPaise: number;
  }> {
    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).lean().exec();
    expect(food).not.toBeNull();

    const addRes = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ foodId: food!._id.toString(), quantity: 2 });
    expect(addRes.status).toBe(200);

    const orderRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', `ord_${new Types.ObjectId().toString()}`)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });
    expect(orderRes.status).toBe(201);

    const parsed = orderDetailResponseSchema.parse(orderRes.body);
    return {
      id: parsed.data.id,
      totalPaise: parsed.data.pricing.totalPaise,
    };
  }

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create({
      binary: { version: '8.0.4' },
    });
    await connectDatabase(mongoServer.getUri());
    await ensureModelIndexes();
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      SessionModel.deleteMany({}),
      FoodModel.deleteMany({}),
      CartModel.deleteMany({}),
      OrderModel.deleteMany({}),
      PaymentAttemptModel.deleteMany({}),
      PaymentSimulationEventModel.deleteMany({}),
    ]);
    await seedFoods();
    customerAToken = await registerCustomer('alice@sappbite.test', 'Alice');
    customerBToken = await registerCustomer('bob@sappbite.test', 'Bob');
    adminToken = await createAdminAndLogin();
  });

  it('enforces auth, RBAC, IDOR protection, and rejects client-supplied payment fields', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);
    const fakeId = new Types.ObjectId().toString();

    expect((await request(app).post('/api/v1/payments/simulations').send({})).status).toBe(401);
    expect((await request(app).get(`/api/v1/payments/simulations/${fakeId}`)).status).toBe(401);
    expect((await request(app).get(`/api/v1/orders/${order.id}/payment-history`)).status).toBe(401);

    // Admin cannot call customer payment simulation endpoint
    const adminAttempt = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'APPROVE',
        idempotencyKey: 'sim_admin_blocked_1',
      });
    expect(adminAttempt.status).toBe(403);

    // Customer cannot call admin resolve or status endpoints
    const custResolve = await request(app)
      .post(`/api/v1/admin/payment-simulations/${fakeId}/resolve`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ outcome: 'APPROVE' });
    expect(custResolve.status).toBe(403);

    const custStatus = await request(app)
      .patch(`/api/v1/admin/orders/${order.id}/status`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ orderStatus: 'CONFIRMED' });
    expect(custStatus.status).toBe(403);

    // Customer B cannot simulate or read Customer A's order payment history
    const idorSim = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerBToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_UPI',
        scenario: 'APPROVE',
        idempotencyKey: 'sim_idor_attempt_1',
      });
    expect(idorSim.status).toBe(403);

    const idorHistory = await request(app)
      .get(`/api/v1/orders/${order.id}/payment-history`)
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(idorHistory.status).toBe(403);

    // Rejects client-supplied amountPaise / currency / status via .strict()
    const tampered = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'APPROVE',
        idempotencyKey: 'sim_tamper_test_1',
        amountPaise: 100,
        status: 'SIMULATED_SUCCEEDED',
      });
    expect(tampered.status).toBe(400);
  });

  it('executes APPROVE scenario, confirms order, enforces idempotency, and blocks duplicate simulation', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);
    const idempotencyKey = 'sim_approve_key_001';

    const res = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_UPI',
        scenario: 'APPROVE',
        idempotencyKey,
      });

    expect(res.status).toBe(201);
    const parsed = paymentSimulationResponseSchema.parse(res.body);
    expect(parsed.data.isSimulated).toBe(true);
    expect(parsed.data.provider).toBe(SIMULATION_PROVIDER);
    expect(parsed.data.paymentNotice).toBe(SIMULATION_NOTICE);
    expect(parsed.data.attempt.amountPaise).toBe(order.totalPaise);
    expect(parsed.data.attempt.currency).toBe('INR');
    expect(parsed.data.attempt.status).toBe('SIMULATED_SUCCEEDED');
    expect(parsed.data.order.orderStatus).toBe('CONFIRMED');
    expect(parsed.data.order.paymentStatus).toBe('SIMULATED_SUCCEEDED');
    expect(parsed.data.events).toHaveLength(1);
    expect(parsed.data.events[0]?.nextStatus).toBe('SIMULATED_SUCCEEDED');

    // Replay same idempotencyKey -> 200 and no duplicate events
    const replay = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_UPI',
        scenario: 'APPROVE',
        idempotencyKey,
      });
    expect(replay.status).toBe(200);
    const replayParsed = paymentSimulationResponseSchema.parse(replay.body);
    expect(replayParsed.data.attempt.id).toBe(parsed.data.attempt.id);

    const eventCount = await PaymentSimulationEventModel.countDocuments({
      orderId: new Types.ObjectId(order.id),
    });
    expect(eventCount).toBe(1);

    // Same idempotencyKey with different method -> 409 conflict
    const conflict = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'APPROVE',
        idempotencyKey,
      });
    expect(conflict.status).toBe(409);

    // New idempotencyKey on already-confirmed order -> 409 not eligible
    const secondAttempt = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'APPROVE',
        idempotencyKey: 'sim_second_attempt_002',
      });
    expect(secondAttempt.status).toBe(409);

    // Owner can read attempt, Customer B cannot
    const attemptGet = await request(app)
      .get(`/api/v1/payments/simulations/${parsed.data.attempt.id}`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(attemptGet.status).toBe(200);
    expect(paymentAttemptResponseSchema.parse(attemptGet.body).data.attemptReference).toBe(
      parsed.data.attempt.attemptReference,
    );

    const idorAttemptGet = await request(app)
      .get(`/api/v1/payments/simulations/${parsed.data.attempt.id}`)
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(idorAttemptGet.status).toBe(403);
  });

  it('handles DECLINE, CANCEL, and TIMEOUT without confirming order and allows retry to APPROVE', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const failureCases = [
      { scenario: 'DECLINE', expectedStatus: 'SIMULATED_FAILED' },
      { scenario: 'CANCEL', expectedStatus: 'SIMULATED_CANCELLED' },
      { scenario: 'TIMEOUT', expectedStatus: 'SIMULATED_TIMEOUT' },
    ] as const;

    for (const [index, testCase] of failureCases.entries()) {
      const res = await request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order.id,
          method: 'SIMULATED_WALLET',
          scenario: testCase.scenario,
          idempotencyKey: `sim_fail_${index}_${testCase.scenario}`,
        });
      expect(res.status).toBe(201);
      const parsed = paymentSimulationResponseSchema.parse(res.body);
      expect(parsed.data.attempt.status).toBe(testCase.expectedStatus);
      expect(parsed.data.order.orderStatus).toBe('PENDING_PAYMENT');
      expect(parsed.data.order.paymentStatus).toBe(testCase.expectedStatus);

      // Admin cannot start fulfillment while payment is not SIMULATED_SUCCEEDED
      const fulfillAttempt = await request(app)
        .patch(`/api/v1/admin/orders/${order.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ orderStatus: 'CONFIRMED' });
      expect(fulfillAttempt.status).toBe(409);
    }

    // Retry with APPROVE succeeds
    const approveRes = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'APPROVE',
        idempotencyKey: 'sim_retry_approve_final',
      });
    expect(approveRes.status).toBe(201);
    expect(paymentSimulationResponseSchema.parse(approveRes.body).data.order.orderStatus).toBe(
      'CONFIRMED',
    );

    const historyRes = await request(app)
      .get(`/api/v1/orders/${order.id}/payment-history`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(historyRes.status).toBe(200);
    const history = orderPaymentHistoryResponseSchema.parse(historyRes.body);
    expect(history.data.attempts).toHaveLength(4);
    expect(history.data.events).toHaveLength(4);
  });

  it('handles PROCESSING state, blocks fulfillment until admin resolves, and enforces fulfillment state machine', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const procRes = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'PROCESSING',
        idempotencyKey: 'sim_processing_001',
      });
    expect(procRes.status).toBe(201);
    const procParsed = paymentSimulationResponseSchema.parse(procRes.body);
    expect(procParsed.data.attempt.status).toBe('SIMULATED_PROCESSING');
    expect(procParsed.data.order.orderStatus).toBe('PENDING_PAYMENT');

    // Second customer simulation while PROCESSING is blocked
    const dupProc = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_UPI',
        scenario: 'APPROVE',
        idempotencyKey: 'sim_processing_002',
      });
    expect(dupProc.status).toBe(409);

    // Admin resolves PROCESSING -> APPROVE
    const resolveRes = await request(app)
      .post(`/api/v1/admin/payment-simulations/${procParsed.data.attempt.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'APPROVE', reason: 'Verified demo settlement' });
    expect(resolveRes.status).toBe(200);
    const resolvedParsed = paymentSimulationResponseSchema.parse(resolveRes.body);
    expect(resolvedParsed.data.attempt.status).toBe('SIMULATED_SUCCEEDED');
    expect(resolvedParsed.data.order.orderStatus).toBe('CONFIRMED');

    // Re-resolving terminal attempt is rejected
    const reResolve = await request(app)
      .post(`/api/v1/admin/payment-simulations/${procParsed.data.attempt.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'DECLINE' });
    expect(reResolve.status).toBe(409);

    // Invalid fulfillment jump CONFIRMED -> DELIVERED is rejected
    const badJump = await request(app)
      .patch(`/api/v1/admin/orders/${order.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderStatus: 'DELIVERED' });
    expect(badJump.status).toBe(409);

    // Valid fulfillment progression: CONFIRMED -> PREPARING -> READY -> OUT_FOR_DELIVERY -> DELIVERED
    for (const nextStatus of ['PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const) {
      const stepRes = await request(app)
        .patch(`/api/v1/admin/orders/${order.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ orderStatus: nextStatus });
      expect(stepRes.status).toBe(200);
      expect(orderDetailResponseSchema.parse(stepRes.body).data.orderStatus).toBe(nextStatus);
    }

    // Admin payment history matches
    const adminHistory = await request(app)
      .get(`/api/v1/admin/orders/${order.id}/payment-history`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminHistory.status).toBe(200);
    expect(orderPaymentHistoryResponseSchema.parse(adminHistory.body).data.events).toHaveLength(2);
  });

  it('rejects client scenario selection when PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION=false', async () => {
    const lockedApp = createApp({
      environment: 'test',
      authRateLimitMax: { register: 200, login: 200, refresh: 200, logout: 200 },
      paymentSimulator: {
        enabled: true,
        allowScenarioSelection: false,
        defaultScenario: 'DECLINE',
      },
    });

    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).lean().exec();
    expect(food).not.toBeNull();

    await request(lockedApp)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food!._id.toString(), quantity: 1 });

    const orderRes = await request(lockedApp)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', 'ord_locked_app_1')
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });
    const orderId = orderDetailResponseSchema.parse(orderRes.body).data.id;

    // Client-supplied scenario is rejected
    const rejected = await request(lockedApp)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId,
        method: 'SIMULATED_CARD',
        scenario: 'APPROVE',
        idempotencyKey: 'sim_locked_1',
      });
    expect(rejected.status).toBe(403);

    // Omitting scenario uses server default (DECLINE)
    const defaultUsed = await request(lockedApp)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId,
        method: 'SIMULATED_CARD',
        idempotencyKey: 'sim_locked_2',
      });
    expect(defaultUsed.status).toBe(201);
    const parsed = paymentSimulationResponseSchema.parse(defaultUsed.body);
    expect(parsed.data.attempt.scenario).toBe('DECLINE');
    expect(parsed.data.attempt.status).toBe('SIMULATED_FAILED');
  });

  it('returns 503 PAYMENT_SIMULATOR_DISABLED on simulation and resolve when disabled', async () => {
    const disabledApp = createApp({
      environment: 'test',
      authRateLimitMax: { register: 200, login: 200, refresh: 200, logout: 200 },
      paymentSimulator: {
        enabled: false,
        allowScenarioSelection: false,
        defaultScenario: 'APPROVE',
      },
    });

    const order = await createPendingOrderForCustomer(customerAToken);

    const simRes = await request(disabledApp)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        idempotencyKey: 'sim_disabled_1',
      });
    expect(simRes.status).toBe(503);
    expect((simRes.body as { error: { code: string } }).error.code).toBe(
      'PAYMENT_SIMULATOR_DISABLED',
    );

    const resolveRes = await request(disabledApp)
      .post(`/api/v1/admin/payment-simulations/${new Types.ObjectId().toString()}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'APPROVE' });
    expect(resolveRes.status).toBe(503);
    expect((resolveRes.body as { error: { code: string } }).error.code).toBe(
      'PAYMENT_SIMULATOR_DISABLED',
    );
  });

  it('deduplicates concurrent simulations with same idempotencyKey and blocks concurrent different keys', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order.id,
          method: 'SIMULATED_CARD',
          scenario: 'APPROVE',
          idempotencyKey: 'sim_concurrent_same_1',
        }),
      request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order.id,
          method: 'SIMULATED_CARD',
          scenario: 'APPROVE',
          idempotencyKey: 'sim_concurrent_same_1',
        }),
    ]);

    expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 201]);
    const p1 = paymentSimulationResponseSchema.parse(r1.body);
    const p2 = paymentSimulationResponseSchema.parse(r2.body);
    expect(p1.data.attempt.id).toBe(p2.data.attempt.id);
    expect(p1.data.order.orderStatus).toBe('CONFIRMED');
    expect(p2.data.order.orderStatus).toBe('CONFIRMED');
    expect(p1.data.events).toHaveLength(1);
    expect(p2.data.events).toHaveLength(1);
    expect(
      await PaymentAttemptModel.countDocuments({ orderId: new Types.ObjectId(order.id) }),
    ).toBe(1);

    // Concurrent different idempotency keys on another order -> only one succeeds
    const order2 = await createPendingOrderForCustomer(customerAToken);
    const [d1, d2] = await Promise.all([
      request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order2.id,
          method: 'SIMULATED_UPI',
          scenario: 'APPROVE',
          idempotencyKey: 'sim_concurrent_diff_1',
        }),
      request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order2.id,
          method: 'SIMULATED_UPI',
          scenario: 'APPROVE',
          idempotencyKey: 'sim_concurrent_diff_2',
        }),
    ]);

    expect([d1.status, d2.status].sort((a, b) => a - b)).toEqual([201, 409]);
    expect(
      await PaymentAttemptModel.countDocuments({ orderId: new Types.ObjectId(order2.id) }),
    ).toBe(1);
  });

  it('prevents concurrent admin resolve and blocks cancelling an order in SIMULATED_PENDING state', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const procRes = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'PROCESSING',
        idempotencyKey: 'sim_proc_concurrent_1',
      });
    expect(procRes.status).toBe(201);
    const attemptId = paymentSimulationResponseSchema.parse(procRes.body).data.attempt.id;

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/api/v1/admin/payment-simulations/${attemptId}/resolve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ outcome: 'APPROVE' }),
      request(app)
        .post(`/api/v1/admin/payment-simulations/${attemptId}/resolve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ outcome: 'DECLINE' }),
    ]);

    expect([resA.status, resB.status].sort((a, b) => a - b)).toEqual([200, 409]);
    expect(
      await PaymentSimulationEventModel.countDocuments({ orderId: new Types.ObjectId(order.id) }),
    ).toBe(2);

    // Order in SIMULATED_PENDING cannot be cancelled while simulation is in-flight
    const order2 = await createPendingOrderForCustomer(customerAToken);
    await OrderModel.updateOne(
      { _id: new Types.ObjectId(order2.id) },
      { $set: { paymentStatus: 'SIMULATED_PENDING' } },
    );
    const cancelRes = await request(app)
      .patch(`/api/v1/admin/orders/${order2.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderStatus: 'CANCELLED' });
    expect(cancelRes.status).toBe(409);
    expect((cancelRes.body as { error: { code: string } }).error.code).toBe(
      'PAYMENT_SIMULATION_IN_PROGRESS',
    );
  });

  it('waits for in-flight SIMULATED_PENDING attempt to complete when duplicate idempotencyKey arrives mid-flight', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const eventSpy = vi
      .spyOn(
        PaymentSimulationEventModel.prototype as unknown as {
          save: (
            this: { save: (options?: unknown) => Promise<unknown> },
            options?: unknown,
          ) => Promise<unknown>;
        },
        'save',
      )
      .mockImplementationOnce(async function (
        this: { save: (options?: unknown) => Promise<unknown> },
        options,
      ) {
        eventSpy.mockRestore();
        await new Promise((resolve) => setTimeout(resolve, 60));
        return this.save(options);
      });

    try {
      const req1Promise = request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order.id,
          method: 'SIMULATED_CARD',
          scenario: 'APPROVE',
          idempotencyKey: 'sim_inflight_wait_1',
        });

      await new Promise((resolve) => setTimeout(resolve, 20));

      const req2Promise = request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order.id,
          method: 'SIMULATED_CARD',
          scenario: 'APPROVE',
          idempotencyKey: 'sim_inflight_wait_1',
        });

      const [r1, r2] = await Promise.all([req1Promise, req2Promise]);
      expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 201]);
      const p1 = paymentSimulationResponseSchema.parse(r1.body);
      const p2 = paymentSimulationResponseSchema.parse(r2.body);
      expect(p1.data.attempt.id).toBe(p2.data.attempt.id);
      expect(p1.data.attempt.status).toBe('SIMULATED_SUCCEEDED');
      expect(p2.data.attempt.status).toBe('SIMULATED_SUCCEEDED');
      expect(p1.data.order.orderStatus).toBe('CONFIRMED');
      expect(p2.data.order.orderStatus).toBe('CONFIRMED');
      expect(p1.data.events).toHaveLength(1);
      expect(p2.data.events).toHaveLength(1);
    } finally {
      eventSpy.mockRestore();
    }
  });

  it('waits when duplicate idempotencyKey arrives while order is SIMULATED_PENDING before attempt is persisted', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const originalCreate = PaymentAttemptModel.create.bind(PaymentAttemptModel);
    const createSpy = vi.spyOn(PaymentAttemptModel, 'create').mockImplementationOnce((async (
      doc: unknown,
    ) => {
      createSpy.mockRestore();
      await new Promise((resolve) => setTimeout(resolve, 60));
      return originalCreate(doc as never);
    }) as typeof PaymentAttemptModel.create);

    try {
      const req1Promise = request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order.id,
          method: 'SIMULATED_UPI',
          scenario: 'APPROVE',
          idempotencyKey: 'sim_pre_attempt_wait_1',
        });

      await new Promise((resolve) => setTimeout(resolve, 20));

      const req2Promise = request(app)
        .post('/api/v1/payments/simulations')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({
          orderId: order.id,
          method: 'SIMULATED_UPI',
          scenario: 'APPROVE',
          idempotencyKey: 'sim_pre_attempt_wait_1',
        });

      const [r1, r2] = await Promise.all([req1Promise, req2Promise]);
      expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 201]);
      const p1 = paymentSimulationResponseSchema.parse(r1.body);
      const p2 = paymentSimulationResponseSchema.parse(r2.body);
      expect(p1.data.attempt.id).toBe(p2.data.attempt.id);
      expect(p1.data.attempt.status).toBe('SIMULATED_SUCCEEDED');
      expect(p2.data.attempt.status).toBe('SIMULATED_SUCCEEDED');
      expect(p1.data.order.orderStatus).toBe('CONFIRMED');
      expect(p2.data.order.orderStatus).toBe('CONFIRMED');
      expect(p1.data.events).toHaveLength(1);
      expect(p2.data.events).toHaveLength(1);
    } finally {
      createSpy.mockRestore();
    }
  });

  it('blocks cancelling an order while payment is in SIMULATED_PROCESSING state', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const procRes = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'PROCESSING',
        idempotencyKey: 'sim_proc_cancel_guard_1',
      });
    expect(procRes.status).toBe(201);
    const attemptId = paymentSimulationResponseSchema.parse(procRes.body).data.attempt.id;

    // Cancelling order directly while payment is SIMULATED_PROCESSING must be rejected
    const cancelRes = await request(app)
      .patch(`/api/v1/admin/orders/${order.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderStatus: 'CANCELLED' });
    expect(cancelRes.status).toBe(409);
    expect((cancelRes.body as { error: { code: string } }).error.code).toBe(
      'PAYMENT_SIMULATION_IN_PROGRESS',
    );

    // Resolving processing attempt to CANCEL allows cancelling the order afterward
    const resolveRes = await request(app)
      .post(`/api/v1/admin/payment-simulations/${attemptId}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'CANCEL' });
    expect(resolveRes.status).toBe(200);

    const cancelAfterResolve = await request(app)
      .patch(`/api/v1/admin/orders/${order.id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderStatus: 'CANCELLED' });
    expect(cancelAfterResolve.status).toBe(200);
    expect(orderDetailResponseSchema.parse(cancelAfterResolve.body).data.orderStatus).toBe(
      'CANCELLED',
    );
  });

  it('redacts admin userId from customer-facing order statusHistory and payment-history diagnosticMessage', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const procRes = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'PROCESSING',
        idempotencyKey: 'sim_redact_admin_id_1',
      });
    expect(procRes.status).toBe(201);
    const attemptId = paymentSimulationResponseSchema.parse(procRes.body).data.attempt.id;

    const resolveRes = await request(app)
      .post(`/api/v1/admin/payment-simulations/${attemptId}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'APPROVE' });
    expect(resolveRes.status).toBe(200);

    // Fetch admin ID from DB to verify it is never exposed to customer
    const adminOrderRes = await request(app)
      .get(`/api/v1/admin/orders/${order.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminOrderRes.status).toBe(200);
    const adminOrder = orderDetailResponseSchema.parse(adminOrderRes.body).data;
    const adminEntry = adminOrder.statusHistory.find((entry) => entry.actorRole === 'admin');
    expect(adminEntry?.actorId).toBeDefined();
    const adminActorId = adminEntry!.actorId!;

    // Customer order detail must omit admin actorId
    const customerOrderRes = await request(app)
      .get(`/api/v1/orders/${order.id}`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(customerOrderRes.status).toBe(200);
    const customerOrder = orderDetailResponseSchema.parse(customerOrderRes.body).data;
    const customerAdminEntry = customerOrder.statusHistory.find(
      (entry) => entry.actorRole === 'admin',
    );
    expect(customerAdminEntry).toBeDefined();
    expect(customerAdminEntry?.actorId).toBeUndefined();

    // Customer payment history must not leak adminActorId in diagnosticMessage
    const customerHistoryRes = await request(app)
      .get(`/api/v1/orders/${order.id}/payment-history`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(customerHistoryRes.status).toBe(200);
    expect(JSON.stringify(customerHistoryRes.body)).not.toContain(adminActorId);
  });

  it('BUG-07: idempotent retry backfills matching event type when resolved PROCESSING attempt has missing events', async () => {
    const order = await createPendingOrderForCustomer(customerAToken);

    const procRes = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'PROCESSING',
        idempotencyKey: 'sim_backfill_proc_1',
      });
    expect(procRes.status).toBe(201);
    const attemptId = paymentSimulationResponseSchema.parse(procRes.body).data.attempt.id;

    const resolveRes = await request(app)
      .post(`/api/v1/admin/payment-simulations/${attemptId}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ outcome: 'APPROVE' });
    expect(resolveRes.status).toBe(200);

    // Simulate missing event row from partial standalone write
    await PaymentSimulationEventModel.deleteMany({ attemptId });

    const retryRes = await request(app)
      .post('/api/v1/payments/simulations')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        orderId: order.id,
        method: 'SIMULATED_CARD',
        scenario: 'PROCESSING',
        idempotencyKey: 'sim_backfill_proc_1',
      });
    expect(retryRes.status).toBe(200);
    const parsed = paymentSimulationResponseSchema.parse(retryRes.body);
    expect(parsed.data.events).toHaveLength(1);
    expect(parsed.data.events[0]?.eventType).toBe('SIMULATION_SUCCEEDED');
    expect(parsed.data.events[0]?.result).toBe('SUCCEEDED');
  });
});

import {
  orderDetailResponseSchema,
  orderListResponseSchema,
  SIMULATION_NOTICE,
  type OrderDto,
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
  addressLine2: 'Apt 4B',
  city: 'Bengaluru',
  state: 'Karnataka',
  postalCode: '560038',
  instructions: 'Ring bell twice',
};

describe('Order creation, pricing, snapshots, idempotency, and order history (/api/v1/orders)', () => {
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
    ]);
    await seedFoods();
    customerAToken = await registerCustomer('alice@sappbite.test', 'Alice');
    customerBToken = await registerCustomer('bob@sappbite.test', 'Bob');
    adminToken = await createAdminAndLogin();
  });

  it('enforces auth and RBAC on customer and admin order endpoints', async () => {
    const fakeId = new Types.ObjectId().toString();

    expect(
      (await request(app).post('/api/v1/orders').send({ deliveryAddress: VALID_DELIVERY_ADDRESS }))
        .status,
    ).toBe(401);
    expect((await request(app).get('/api/v1/orders')).status).toBe(401);
    expect((await request(app).get(`/api/v1/orders/${fakeId}`)).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/orders')).status).toBe(401);
    expect((await request(app).get(`/api/v1/admin/orders/${fakeId}`)).status).toBe(401);

    // Admin cannot use customer order routes
    expect(
      (
        await request(app)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ deliveryAddress: VALID_DELIVERY_ADDRESS })
      ).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/orders').set('Authorization', `Bearer ${adminToken}`))
        .status,
    ).toBe(403);

    // Customer cannot use admin order routes
    expect(
      (
        await request(app)
          .get('/api/v1/admin/orders')
          .set('Authorization', `Bearer ${customerAToken}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/admin/orders/${fakeId}`)
          .set('Authorization', `Bearer ${customerAToken}`)
      ).status,
    ).toBe(403);
  });

  it('rejects empty cart, invalid delivery fields, and client-supplied prices/statuses', async () => {
    // Empty cart
    const emptyRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });
    expect(emptyRes.status).toBe(400);
    expect((emptyRes.body as { error: { code: string } }).error.code).toBe('CART_EMPTY');

    // Invalid phone & manipulated totalPaise
    const invalidRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        deliveryAddress: {
          ...VALID_DELIVERY_ADDRESS,
          phone: '0000000000',
        },
        totalPaise: 100,
        orderStatus: 'CONFIRMED',
      });
    expect(invalidRes.status).toBe(400);
    expect((invalidRes.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects unavailable or archived foods without clearing the cart or creating an order', async () => {
    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).exec();
    expect(food).not.toBeNull();
    const foodId = food!._id.toString();

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId, quantity: 2 });

    // Mark food unavailable after it was added to cart
    await FoodModel.updateOne({ _id: food!._id }, { $set: { isAvailable: false } });

    const unavailableRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });
    expect(unavailableRes.status).toBe(409);
    expect((unavailableRes.body as { error: { code: string } }).error.code).toBe(
      'FOOD_UNAVAILABLE',
    );
    expect(await OrderModel.countDocuments({})).toBe(0);

    // Cart must NOT be cleared on failure
    const cartAfter = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect((cartAfter.body as { data: { items: unknown[] } }).data.items).toHaveLength(1);

    // Deactivate food
    await FoodModel.updateOne({ _id: food!._id }, { $set: { isAvailable: true, isActive: false } });
    const archivedRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });
    expect(archivedRes.status).toBe(409);
    expect((archivedRes.body as { error: { code: string } }).error.code).toBe('STALE_CART_ITEM');
    expect(await OrderModel.countDocuments({})).toBe(0);
  });

  it('creates an immutable pending-payment order, clears cart after persistence, and supports idempotent retries', async () => {
    const foods = await FoodModel.find({ isActive: true, isAvailable: true }).limit(2).exec();
    expect(foods).toHaveLength(2);
    const food1 = foods[0]!;
    const food2 = foods[1]!;

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food1._id.toString(), quantity: 2 });
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food2._id.toString(), quantity: 1 });

    const idempotencyKey = 'checkout-idem-key-12345';
    const createRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });

    expect(createRes.status).toBe(201);
    expect(orderDetailResponseSchema.safeParse(createRes.body).success).toBe(true);

    const order = (createRes.body as { data: OrderDto }).data;
    const expectedSubtotal = food1.pricePaise * 2 + food2.pricePaise * 1;
    const expectedTax = Math.round((expectedSubtotal * 500) / 10_000);
    expect(order.orderStatus).toBe('PENDING_PAYMENT');
    expect(order.paymentStatus).toBe('NOT_STARTED');
    expect(order.isPaymentSimulated).toBe(true);
    expect(order.paymentNotice).toBe(SIMULATION_NOTICE);
    expect(order.currency).toBe('INR');
    expect(order.pricing.subtotalPaise).toBe(expectedSubtotal);
    expect(order.pricing.deliveryFeePaise).toBe(4000);
    expect(order.pricing.taxPaise).toBe(expectedTax);
    expect(order.pricing.discountPaise).toBe(0);
    expect(order.pricing.totalPaise).toBe(expectedSubtotal + 4000 + expectedTax);
    expect(order.statusHistory).toHaveLength(1);
    expect(order.statusHistory[0]?.toStatus).toBe('PENDING_PAYMENT');

    // Cart is cleared after order persistence
    const cartRes = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect((cartRes.body as { data: { items: unknown[] } }).data.items).toHaveLength(0);

    // Idempotent duplicate submission returns same order (200) even though cart is now empty
    const replayRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });
    expect(replayRes.status).toBe(200);
    expect((replayRes.body as { data: OrderDto }).data.id).toBe(order.id);
    expect((replayRes.body as { data: OrderDto }).data.orderNumber).toBe(order.orderNumber);
    expect(await OrderModel.countDocuments({})).toBe(1);

    // Reusing same key with different address returns 409 conflict
    const conflictRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({
        deliveryAddress: {
          ...VALID_DELIVERY_ADDRESS,
          addressLine1: '99 Residency Road',
        },
      });
    expect(conflictRes.status).toBe(409);
    expect((conflictRes.body as { error: { code: string } }).error.code).toBe(
      'IDEMPOTENCY_KEY_CONFLICT',
    );

    // Mutating catalog food price later does NOT mutate the persisted order snapshot
    await FoodModel.updateOne(
      { _id: food1._id },
      { $set: { pricePaise: food1.pricePaise + 9900, name: 'Renamed Dish' } },
    );
    const detailRes = await request(app)
      .get(`/api/v1/orders/${order.id}`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(detailRes.status).toBe(200);
    const fetched = (detailRes.body as { data: OrderDto }).data;
    expect(fetched.items[0]?.name).toBe(food1.name);
    expect(fetched.items[0]?.unitPricePaise).toBe(food1.pricePaise);
    expect(fetched.pricing.totalPaise).toBe(order.pricing.totalPaise);
  });

  it('enforces cross-user IDOR protection, paginated customer history, and admin order queue', async () => {
    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).exec();
    expect(food).not.toBeNull();

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food!._id.toString(), quantity: 1 });

    const createRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });
    expect(createRes.status).toBe(201);
    const order = (createRes.body as { data: OrderDto }).data;

    // Customer B cannot read Customer A's order (IDOR denied)
    const idorRes = await request(app)
      .get(`/api/v1/orders/${order.id}`)
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(idorRes.status).toBe(403);

    // Invalid and missing order IDs
    expect(
      (
        await request(app)
          .get('/api/v1/orders/not-an-id')
          .set('Authorization', `Bearer ${customerAToken}`)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .get(`/api/v1/orders/${new Types.ObjectId().toString()}`)
          .set('Authorization', `Bearer ${customerAToken}`)
      ).status,
    ).toBe(404);

    // Customer A sees own order in paginated list; Customer B sees empty list
    const listARes = await request(app)
      .get('/api/v1/orders?page=1&pageSize=10')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(listARes.status).toBe(200);
    expect(orderListResponseSchema.safeParse(listARes.body).success).toBe(true);
    expect((listARes.body as { data: { items: OrderDto[] } }).data.items).toHaveLength(1);

    const listBRes = await request(app)
      .get('/api/v1/orders')
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(listBRes.status).toBe(200);
    expect((listBRes.body as { data: { items: OrderDto[] } }).data.items).toHaveLength(0);

    // Admin order list with filters & detail
    const adminListRes = await request(app)
      .get(
        `/api/v1/admin/orders?status=PENDING_PAYMENT&search=${encodeURIComponent(order.orderNumber)}`,
      )
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminListRes.status).toBe(200);
    expect(orderListResponseSchema.safeParse(adminListRes.body).success).toBe(true);
    expect((adminListRes.body as { data: { items: OrderDto[] } }).data.items).toHaveLength(1);

    const adminDetailRes = await request(app)
      .get(`/api/v1/admin/orders/${order.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDetailRes.status).toBe(200);
    expect((adminDetailRes.body as { data: OrderDto }).data.id).toBe(order.id);

    // Invalid calendar dates in admin date filters return 400 VALIDATION_ERROR (never 500)
    const badDateRes = await request(app)
      .get('/api/v1/admin/orders?dateFrom=2026-02-30')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badDateRes.status).toBe(400);
    expect((badDateRes.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');

    // Duplicate/array query params (e.g. search=foo&search=bar) are rejected with 400 VALIDATION_ERROR
    const arrayQueryRes = await request(app)
      .get('/api/v1/admin/orders?search=foo&search=bar')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(arrayQueryRes.status).toBe(400);
    expect((arrayQueryRes.body as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
  });

  it('prevents double-order race on concurrent POST /orders without Idempotency-Key', async () => {
    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).exec();
    expect(food).not.toBeNull();

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food!._id.toString(), quantity: 2 });

    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ deliveryAddress: VALID_DELIVERY_ADDRESS }),
      request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ deliveryAddress: VALID_DELIVERY_ADDRESS }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);
    const failed = res1.status === 400 ? res1 : res2;
    expect((failed.body as { error: { code: string } }).error.code).toBe('CART_EMPTY');
    expect(await OrderModel.countDocuments({})).toBe(1);
  });

  it('deduplicates concurrent POST /orders with the same Idempotency-Key', async () => {
    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).exec();
    expect(food).not.toBeNull();

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food!._id.toString(), quantity: 1 });

    const key = 'concurrent-idem-key-999';
    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerAToken}`)
        .set('Idempotency-Key', key)
        .send({ deliveryAddress: VALID_DELIVERY_ADDRESS }),
      request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerAToken}`)
        .set('Idempotency-Key', key)
        .send({ deliveryAddress: VALID_DELIVERY_ADDRESS }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 201]);
    expect((res1.body as { data: OrderDto }).data.id).toBe(
      (res2.body as { data: OrderDto }).data.id,
    );
    expect(await OrderModel.countDocuments({})).toBe(1);
  });

  it('restores claimed cart on transient order.save() failure so idempotent retry succeeds', async () => {
    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).exec();
    expect(food).not.toBeNull();

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food!._id.toString(), quantity: 2 });

    const saveSpy = vi
      .spyOn(OrderModel.prototype, 'save')
      .mockRejectedValueOnce(new Error('Transient database write failure'));

    const key = 'transient-retry-key-123';
    const firstRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', key)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });

    saveSpy.mockRestore();

    expect(firstRes.status).toBe(500);
    expect(await OrderModel.countDocuments({})).toBe(0);

    // Cart was restored after transient failure
    const cartAfterFail = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect((cartAfterFail.body as { data: { items: unknown[] } }).data.items).toHaveLength(1);

    // Idempotent retry now succeeds and clears the cart
    const retryRes = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerAToken}`)
      .set('Idempotency-Key', key)
      .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });
    expect(retryRes.status).toBe(201);
    expect(await OrderModel.countDocuments({})).toBe(1);

    const cartAfterRetry = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect((cartAfterRetry.body as { data: { items: unknown[] } }).data.items).toHaveLength(0);
  });

  it('waits for in-flight order creation when a concurrent Idempotency-Key retry arrives after cart clear', async () => {
    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).exec();
    expect(food).not.toBeNull();

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food!._id.toString(), quantity: 1 });

    const saveSpy = vi
      .spyOn(
        OrderModel.prototype as unknown as {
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
        saveSpy.mockRestore();
        await new Promise((resolve) => setTimeout(resolve, 60));
        return this.save(options);
      });

    const key = 'delayed-save-idem-key-456';
    try {
      const req1Promise = request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerAToken}`)
        .set('Idempotency-Key', key)
        .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });

      await new Promise((resolve) => setTimeout(resolve, 20));

      const req2Promise = request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerAToken}`)
        .set('Idempotency-Key', key)
        .send({ deliveryAddress: VALID_DELIVERY_ADDRESS });

      const [res1, res2] = await Promise.all([req1Promise, req2Promise]);
      expect([res1.status, res2.status].sort((a, b) => a - b)).toEqual([200, 201]);
      expect((res1.body as { data: OrderDto }).data.id).toBe(
        (res2.body as { data: OrderDto }).data.id,
      );
      expect(await OrderModel.countDocuments({})).toBe(1);
    } finally {
      saveSpy.mockRestore();
    }
  });
});

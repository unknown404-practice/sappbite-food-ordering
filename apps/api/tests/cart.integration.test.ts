import {
  CART_MAX_ITEM_QUANTITY,
  cartResponseSchema,
  DEFAULT_PRICING_POLICY,
  type CartDto,
} from '@sappbite/contracts';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/infrastructure/database.js';
import {
  CartModel,
  ensureModelIndexes,
  FoodModel,
  SessionModel,
  UserModel,
} from '../src/models/index.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedFoods } from '../src/seed/seed.js';

describe('Server-backed Cart API (/api/v1/cart)', () => {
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
  }, 180_000);

  afterAll(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      CartModel.deleteMany({}),
      FoodModel.deleteMany({}),
      UserModel.deleteMany({}),
      SessionModel.deleteMany({}),
    ]);

    await seedFoods();
    customerAToken = await registerCustomer('alice@sappbite.test', 'Alice');
    customerBToken = await registerCustomer('bob@sappbite.test', 'Bob');
    adminToken = await createAdminAndLogin();
  });

  it('rejects unauthenticated and admin-role access to all cart endpoints', async () => {
    const fakeId = new Types.ObjectId().toString();

    for (const [method, path, body] of [
      ['get', '/api/v1/cart', undefined],
      ['post', '/api/v1/cart/items', { foodId: fakeId, quantity: 1 }],
      ['patch', `/api/v1/cart/items/${fakeId}`, { quantity: 2 }],
      ['delete', `/api/v1/cart/items/${fakeId}`, undefined],
      ['delete', '/api/v1/cart', undefined],
    ] as const) {
      const unauth = await request(app)[method](path).send(body);
      expect(unauth.status).toBe(401);

      const adminRes = await request(app)
        [method](path)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(body);
      expect(adminRes.status).toBe(403);
    }
  });

  it('supports add, deduplicated increment, update, remove, clear, and customer isolation', async () => {
    const foods = await FoodModel.find({ isActive: true, isAvailable: true })
      .limit(2)
      .lean()
      .exec();
    const food1 = foods[0]!;
    const food2 = foods[1]!;

    // Initial empty cart
    const emptyRes = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(emptyRes.status).toBe(200);
    const parsedEmpty = cartResponseSchema.parse(emptyRes.body);
    expect(parsedEmpty.data.items).toHaveLength(0);
    expect(parsedEmpty.data.pricing.totalPaise).toBe(0);
    expect(parsedEmpty.data.pricingPolicy).toEqual(DEFAULT_PRICING_POLICY);

    // Add food1 (qty 2)
    const add1 = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food1._id.toString(), quantity: 2 });
    expect(add1.status).toBe(200);
    let cartA: CartDto = cartResponseSchema.parse(add1.body).data;
    expect(cartA.items).toHaveLength(1);
    expect(cartA.itemCount).toBe(2);

    // Add food1 again (qty 1) -> merges into 3 without duplicate rows
    const add1Again = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food1._id.toString(), quantity: 1 });
    expect(add1Again.status).toBe(200);
    cartA = cartResponseSchema.parse(add1Again.body).data;
    expect(cartA.items).toHaveLength(1);
    expect(cartA.items[0]!.quantity).toBe(3);
    expect(cartA.items[0]!.unitPricePaise).toBe(food1.pricePaise);
    expect(cartA.items[0]!.lineTotalPaise).toBe(food1.pricePaise * 3);

    // Add food2 (qty 1) and verify server-calculated pricing
    const add2 = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: food2._id.toString(), quantity: 1 });
    expect(add2.status).toBe(200);
    cartA = cartResponseSchema.parse(add2.body).data;
    expect(cartA.distinctItemCount).toBe(2);
    expect(cartA.itemCount).toBe(4);
    const expectedSubtotal = food1.pricePaise * 3 + food2.pricePaise;
    const expectedTax = Math.round((expectedSubtotal * DEFAULT_PRICING_POLICY.taxRateBps) / 10_000);
    expect(cartA.pricing.subtotalPaise).toBe(expectedSubtotal);
    expect(cartA.pricing.deliveryFeePaise).toBe(DEFAULT_PRICING_POLICY.deliveryFeePaise);
    expect(cartA.pricing.taxPaise).toBe(expectedTax);
    expect(cartA.pricing.totalPaise).toBe(
      expectedSubtotal + DEFAULT_PRICING_POLICY.deliveryFeePaise + expectedTax,
    );

    // Customer B's cart remains completely isolated
    const cartBRes = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerBToken}`);
    expect(cartBRes.status).toBe(200);
    expect(cartResponseSchema.parse(cartBRes.body).data.items).toHaveLength(0);

    // Update food1 quantity to 5
    const patchRes = await request(app)
      .patch(`/api/v1/cart/items/${food1._id.toString()}`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ quantity: 5 });
    expect(patchRes.status).toBe(200);
    cartA = cartResponseSchema.parse(patchRes.body).data;
    expect(cartA.items.find((i) => i.foodId === food1._id.toString())?.quantity).toBe(5);

    // Remove food1
    const delItemRes = await request(app)
      .delete(`/api/v1/cart/items/${food1._id.toString()}`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(delItemRes.status).toBe(200);
    cartA = cartResponseSchema.parse(delItemRes.body).data;
    expect(cartA.items).toHaveLength(1);
    expect(cartA.items[0]!.foodId).toBe(food2._id.toString());

    // Clear cart
    const clearRes = await request(app)
      .delete('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(clearRes.status).toBe(200);
    cartA = cartResponseSchema.parse(clearRes.body).data;
    expect(cartA.items).toHaveLength(0);
    expect(cartA.pricing.totalPaise).toBe(0);
  });

  it('rejects unavailable foods, invalid quantities, invalid IDs, and client-supplied prices', async () => {
    const foods = await FoodModel.find({ isActive: true }).limit(2).lean().exec();
    const availableFood = foods[0]!;
    const unavailableFood = foods[1]!;

    await FoodModel.updateOne({ _id: unavailableFood._id }, { $set: { isAvailable: false } });

    // Unavailable food cannot be added
    const unavailAdd = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: unavailableFood._id.toString(), quantity: 1 });
    expect(unavailAdd.status).toBe(409);

    // Client-supplied pricePaise / totalPaise rejected
    const spoofedPrice = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({
        foodId: availableFood._id.toString(),
        quantity: 1,
        pricePaise: 100,
      });
    expect(spoofedPrice.status).toBe(400);

    // Bounded quantity checks
    for (const badQty of [0, -1, 1.5, CART_MAX_ITEM_QUANTITY + 1]) {
      const badAdd = await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ foodId: availableFood._id.toString(), quantity: badQty });
      expect(badAdd.status).toBe(400);
    }

    // Exceeding max quantity across repeated adds
    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: availableFood._id.toString(), quantity: CART_MAX_ITEM_QUANTITY });
    const overLimit = await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: availableFood._id.toString(), quantity: 1 });
    expect(overLimit.status).toBe(400);

    // Invalid ObjectId
    const badId = await request(app)
      .patch('/api/v1/cart/items/not-an-object-id')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ quantity: 2 });
    expect(badId.status).toBe(400);
  });

  it('gracefully handles deleted, archived, and newly-unavailable foods in existing carts', async () => {
    const foods = await FoodModel.find({ isActive: true, isAvailable: true })
      .limit(3)
      .lean()
      .exec();
    const deletedFood = foods[0]!;
    const archivedFood = foods[1]!;
    const toggledFood = foods[2]!;

    for (const f of [deletedFood, archivedFood, toggledFood]) {
      const res = await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ foodId: f._id.toString(), quantity: 2 });
      expect(res.status).toBe(200);
    }

    // Admin deletes food1, soft-archives food2, and marks food3 unavailable
    await FoodModel.deleteOne({ _id: deletedFood._id });
    await FoodModel.updateOne(
      { _id: archivedFood._id },
      { $set: { isActive: false, isAvailable: false } },
    );
    await FoodModel.updateOne({ _id: toggledFood._id }, { $set: { isAvailable: false } });

    const getRes = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(getRes.status).toBe(200);

    const cart = cartResponseSchema.parse(getRes.body).data;
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]!.foodId).toBe(toggledFood._id.toString());
    expect(cart.items[0]!.isAvailable).toBe(false);
    expect(cart.hasUnavailableItems).toBe(true);
    expect(cart.pricing.subtotalPaise).toBe(0);
    expect(cart.pricing.totalPaise).toBe(0);
    expect(cart.notices.map((n) => n.code)).toEqual(
      expect.arrayContaining(['FOOD_REMOVED', 'FOOD_UNAVAILABLE']),
    );

    // Updating quantity of unavailable item is rejected
    const updateUnavail = await request(app)
      .patch(`/api/v1/cart/items/${toggledFood._id.toString()}`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ quantity: 3 });
    expect(updateUnavail.status).toBe(409);

    // Removing unavailable item succeeds
    const removeUnavail = await request(app)
      .delete(`/api/v1/cart/items/${toggledFood._id.toString()}`)
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(removeUnavail.status).toBe(200);
    expect(cartResponseSchema.parse(removeUnavail.body).data.items).toHaveLength(0);
  });

  it('handles concurrent POST /api/v1/cart/items requests without lost updates or duplicate rows', async () => {
    const foods = await FoodModel.find({ isActive: true, isAvailable: true })
      .limit(2)
      .lean()
      .exec();
    const food1 = foods[0]!;
    const food2 = foods[1]!;

    // Two concurrent adds of the same food on an initially empty cart
    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ foodId: food1._id.toString(), quantity: 1 }),
      request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ foodId: food1._id.toString(), quantity: 1 }),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    // Two concurrent adds of different foods on an existing cart
    const [resC, resD] = await Promise.all([
      request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ foodId: food1._id.toString(), quantity: 1 }),
      request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ foodId: food2._id.toString(), quantity: 2 }),
    ]);

    expect(resC.status).toBe(200);
    expect(resD.status).toBe(200);

    const finalRes = await request(app)
      .get('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`);
    expect(finalRes.status).toBe(200);

    const finalCart = cartResponseSchema.parse(finalRes.body).data;
    expect(finalCart.distinctItemCount).toBe(2);
    expect(finalCart.itemCount).toBe(5);
    expect(finalCart.items.find((i) => i.foodId === food1._id.toString())?.quantity).toBe(3);
    expect(finalCart.items.find((i) => i.foodId === food2._id.toString())?.quantity).toBe(2);
  });

  it('increments __v on removeCartItem and clearCustomerCart to preserve optimistic concurrency', async () => {
    const food = await FoodModel.findOne({ isActive: true, isAvailable: true }).lean().exec();
    expect(food).not.toBeNull();
    const foodId = food!._id.toString();

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId, quantity: 1 })
      .expect(200);

    const beforeRemove = await CartModel.findOne({}).lean().exec();
    const v0 = beforeRemove?.__v ?? 0;

    await request(app)
      .delete(`/api/v1/cart/items/${foodId}`)
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(200);

    const afterRemove = await CartModel.findOne({}).lean().exec();
    expect(afterRemove?.__v).toBeGreaterThan(v0);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId, quantity: 2 })
      .expect(200);

    const beforeClear = await CartModel.findOne({}).lean().exec();
    const vBeforeClear = beforeClear?.__v ?? 0;

    await request(app)
      .delete('/api/v1/cart')
      .set('Authorization', `Bearer ${customerAToken}`)
      .expect(200);

    const afterClear = await CartModel.findOne({}).lean().exec();
    expect(afterClear?.__v).toBeGreaterThan(vBeforeClear);
  });

  it('handles concurrent removeCartItem and addCartItem while normalizing an archived item without VersionError', async () => {
    const foods = await FoodModel.find({ isActive: true, isAvailable: true })
      .limit(3)
      .lean()
      .exec();
    expect(foods).toHaveLength(3);
    const [archivedFood, keptFood, addedFood] = foods as [
      (typeof foods)[number],
      (typeof foods)[number],
      (typeof foods)[number],
    ];

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: archivedFood._id.toString(), quantity: 1 })
      .expect(200);

    await request(app)
      .post('/api/v1/cart/items')
      .set('Authorization', `Bearer ${customerAToken}`)
      .send({ foodId: keptFood._id.toString(), quantity: 1 })
      .expect(200);

    // Archive one food so normalizeAndBuildCartDto must persist pruning
    await FoodModel.updateOne({ _id: archivedFood._id }, { $set: { isActive: false } }).exec();

    const [removeRes, addRes, getRes] = await Promise.all([
      request(app)
        .delete(`/api/v1/cart/items/${keptFood._id.toString()}`)
        .set('Authorization', `Bearer ${customerAToken}`),
      request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${customerAToken}`)
        .send({ foodId: addedFood._id.toString(), quantity: 1 }),
      request(app).get('/api/v1/cart').set('Authorization', `Bearer ${customerAToken}`),
    ]);

    expect(removeRes.status).toBe(200);
    expect(addRes.status).toBe(200);
    expect(getRes.status).toBe(200);
  });
});

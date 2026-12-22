import {
  apiErrorResponseSchema,
  FOOD_CATEGORIES,
  foodDetailResponseSchema,
  foodListResponseSchema,
  readinessResponseSchema,
} from '@sappbite/contracts';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
import { resetLocalFoods } from '../src/seed/reset.js';
import { seedFoods } from '../src/seed/seed.js';

describe('MongoDB models, seeding, readiness, and read-only foods API', () => {
  let mongoServer: MongoMemoryServer;
  const app = createApp({ environment: 'test' });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create({
      binary: {
        version: '8.0.4',
      },
    });
    await connectDatabase(mongoServer.getUri());
  }, 180_000);

  afterAll(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await FoodModel.deleteMany({});
  });

  it('reports database readiness on /api/v1/ready when connected', async () => {
    const response = await request(app).get('/api/v1/ready');
    expect(response.status).toBe(200);
    const parsed = readinessResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.data.status).toBe('ready');
      expect(parsed.data.data.checks.database).toBe('connected');
    }
  });

  it('seeds 32 unique foods across 8 categories idempotently and enforces indexes', async () => {
    await ensureModelIndexes();
    const first = await seedFoods();
    expect(first.insertedCount).toBe(32);
    expect(first.totalSeeded).toBe(32);

    const second = await seedFoods();
    expect(second.insertedCount).toBe(0);
    expect(second.matchedCount).toBe(32);

    const total = await FoodModel.countDocuments({});
    expect(total).toBe(32);

    const categories = await FoodModel.distinct('category');
    expect(categories.sort()).toEqual([...FOOD_CATEGORIES].sort());

    const foodIndexes = await FoodModel.collection.indexes();
    expect(foodIndexes.some((idx) => idx.unique && idx.key['slug'] === 1)).toBe(true);

    const userIndexes = await UserModel.collection.indexes();
    expect(userIndexes.some((idx) => idx.unique && idx.key['emailNormalized'] === 1)).toBe(true);

    const cartIndexes = await CartModel.collection.indexes();
    expect(cartIndexes.some((idx) => idx.unique && idx.key['userId'] === 1)).toBe(true);

    const orderIndexes = await OrderModel.collection.indexes();
    expect(orderIndexes.some((idx) => idx.unique && idx.key['orderNumber'] === 1)).toBe(true);

    const attemptIndexes = await PaymentAttemptModel.collection.indexes();
    expect(attemptIndexes.some((idx) => idx.unique && idx.key['attemptReference'] === 1)).toBe(
      true,
    );

    const eventIndexes = await PaymentSimulationEventModel.collection.indexes();
    expect(eventIndexes.some((idx) => idx.unique && idx.key['eventKey'] === 1)).toBe(true);
  });

  it('excludes secret fields from User and Session serialization and blocks production reset', async () => {
    const user = new UserModel({
      name: 'Test Customer',
      emailNormalized: 'customer@example.com',
      passwordHash: '$argon2id$fakehash',
      role: 'customer',
    });
    const userJson = user.toJSON();
    expect(Reflect.get(userJson, 'passwordHash')).toBeUndefined();

    const session = new SessionModel({
      userId: user._id,
      refreshTokenHash: 'secret-refresh-hash',
      expiresAt: new Date(Date.now() + 60_000),
    });
    const sessionJson = session.toJSON();
    expect(Reflect.get(sessionJson, 'refreshTokenHash')).toBeUndefined();

    await expect(resetLocalFoods('production')).rejects.toThrow('production');
    await expect(resetLocalFoods('PRODUCTION')).rejects.toThrow('production');
    await expect(resetLocalFoods(' production ')).rejects.toThrow('production');
  });

  it('persists PaymentAttempt metadata as a typed Map<string, string>', async () => {
    const attempt = await PaymentAttemptModel.create({
      attemptReference: 'att_test_map_1',
      orderId: new Types.ObjectId(),
      userId: new Types.ObjectId(),
      amountPaise: 24900,
      method: 'SIMULATED_UPI',
      scenario: 'APPROVE',
      status: 'SIMULATED_SUCCEEDED',
      idempotencyKey: 'idem_key_map_12345',
      metadata: new Map([['channel', 'storefront-demo']]),
    });

    const reloaded = await PaymentAttemptModel.findById(attempt._id).exec();
    expect(reloaded?.metadata).toBeInstanceOf(Map);
    expect(reloaded?.metadata?.get('channel')).toBe('storefront-demo');
  });

  it('lists, filters, searches, and paginates persisted foods safely', async () => {
    await seedFoods();
    await FoodModel.create([
      {
        name: 'Hidden Archived Dish',
        slug: 'hidden-archived-dish',
        description: 'Should never appear on public catalog endpoints.',
        pricePaise: 15000,
        category: 'Salad',
        imageKey: 'salad-archived',
        isAvailable: true,
        isActive: false,
      },
      {
        name: 'Sold Out Seasonal Salad',
        slug: 'sold-out-seasonal-salad',
        description: 'Visible as unavailable on catalog.',
        pricePaise: 19900,
        category: 'Salad',
        imageKey: 'salad-sold-out',
        isAvailable: false,
        isActive: true,
      },
    ]);

    const page1 = await request(app).get('/api/v1/foods');
    expect(page1.status).toBe(200);
    const parsedPage1 = foodListResponseSchema.parse(page1.body);
    expect(parsedPage1.data.items).toHaveLength(12);
    expect(parsedPage1.data.pagination.totalItems).toBe(33);
    expect(parsedPage1.data.pagination.totalPages).toBe(3);
    expect(parsedPage1.data.pagination.hasNextPage).toBe(true);
    expect(parsedPage1.data.pagination.hasPreviousPage).toBe(false);

    const saladOnly = await request(app).get('/api/v1/foods?category=Salad&available=true');
    expect(saladOnly.status).toBe(200);
    const parsedSalad = foodListResponseSchema.parse(saladOnly.body);
    expect(parsedSalad.data.items).toHaveLength(4);
    expect(parsedSalad.data.items.every((item) => item.isActive && item.isAvailable)).toBe(true);

    const searchResult = await request(app).get('/api/v1/foods?search=Quinoa');
    expect(searchResult.status).toBe(200);
    const parsedSearch = foodListResponseSchema.parse(searchResult.body);
    expect(parsedSearch.data.items).toHaveLength(1);
    expect(parsedSearch.data.items[0]?.slug).toBe('clover-quinoa-bowl');

    const regexSafe = await request(app).get('/api/v1/foods?search=%28%5B.*%2B');
    expect(regexSafe.status).toBe(200);
    expect(foodListResponseSchema.parse(regexSafe.body).data.items).toHaveLength(0);

    const invalidQuery = await request(app).get('/api/v1/foods?page=0&pageSize=99');
    expect(invalidQuery.status).toBe(400);
    const parsedError = apiErrorResponseSchema.parse(invalidQuery.body);
    expect(parsedError.error.code).toBe('VALIDATION_ERROR');

    const unavailableOnly = await request(app).get('/api/v1/foods?available=false');
    expect(unavailableOnly.status).toBe(200);
    const parsedUnavailable = foodListResponseSchema.parse(unavailableOnly.body);
    expect(parsedUnavailable.data.items).toHaveLength(1);
    expect(parsedUnavailable.data.items[0]?.slug).toBe('sold-out-seasonal-salad');

    const beyondLastPage = await request(app).get('/api/v1/foods?page=99&pageSize=12');
    expect(beyondLastPage.status).toBe(200);
    const parsedBeyond = foodListResponseSchema.parse(beyondLastPage.body);
    expect(parsedBeyond.data.items).toHaveLength(0);
    expect(parsedBeyond.data.pagination.hasNextPage).toBe(false);
    expect(parsedBeyond.data.pagination.hasPreviousPage).toBe(true);

    const blankSearch = await request(app).get('/api/v1/foods?search=%20%20');
    expect(blankSearch.status).toBe(400);
    expect(apiErrorResponseSchema.parse(blankSearch.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('fetches food detail by ID and rejects invalid, missing, or inactive foods', async () => {
    await seedFoods();
    const active = await FoodModel.findOne({ slug: 'greek-garden-salad' }).exec();
    const inactive = await FoodModel.create({
      name: 'Inactive Item',
      slug: 'inactive-item',
      description: 'Archived menu item.',
      pricePaise: 12000,
      category: 'Rolls',
      imageKey: 'rolls-inactive',
      isAvailable: true,
      isActive: false,
    });

    const ok = await request(app).get(`/api/v1/foods/${active!._id.toString()}`);
    expect(ok.status).toBe(200);
    expect(foodDetailResponseSchema.parse(ok.body).data.slug).toBe('greek-garden-salad');

    const badId = await request(app).get('/api/v1/foods/not-an-object-id');
    expect(badId.status).toBe(400);
    expect(apiErrorResponseSchema.parse(badId.body).error.code).toBe('INVALID_FOOD_ID');

    const missing = await request(app).get('/api/v1/foods/65a000000000000000000099');
    expect(missing.status).toBe(404);
    expect(apiErrorResponseSchema.parse(missing.body).error.code).toBe('FOOD_NOT_FOUND');

    const archived = await request(app).get(`/api/v1/foods/${inactive._id.toString()}`);
    expect(archived.status).toBe(404);
    expect(apiErrorResponseSchema.parse(archived.body).error.code).toBe('FOOD_NOT_FOUND');
  });
});

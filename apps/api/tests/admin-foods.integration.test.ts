import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  adminDashboardSummaryResponseSchema,
  deleteFoodResponseSchema,
  foodDetailResponseSchema,
  foodListResponseSchema,
  uploadedFoodImageResponseSchema,
} from '@sappbite/contracts';
import { MongoMemoryServer } from 'mongodb-memory-server';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/infrastructure/database.js';
import {
  ensureModelIndexes,
  FoodModel,
  OrderModel,
  SessionModel,
  UserModel,
} from '../src/models/index.js';
import { seedAdminUser } from '../src/seed/seed-admin.js';

async function createSamplePng(width = 64, height = 64): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 210, g: 90, b: 40, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

async function createSampleJpeg(width = 64, height = 64): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 45, g: 130, b: 85 },
    },
  })
    .jpeg()
    .toBuffer();
}

async function createSampleWebp(width = 64, height = 64): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 90, g: 60, b: 190, alpha: 1 },
    },
  })
    .webp()
    .toBuffer();
}

describe('Admin food management, dashboard, and secure image upload pipeline', () => {
  let mongoServer: MongoMemoryServer;
  let uploadDir: string;
  let app: ReturnType<typeof createApp>;

  let adminAccessToken = '';
  let customerAccessToken = '';
  let customerId = '';

  beforeAll(async () => {
    uploadDir = mkdtempSync(join(tmpdir(), 'sappbite-uploads-test-'));
    app = createApp({
      environment: 'test',
      uploadDir,
      maxUploadBytes: 32_768,
      authRateLimitMax: {
        register: 50,
        login: 50,
        refresh: 50,
      },
    });

    mongoServer = await MongoMemoryServer.create({
      binary: {
        version: '8.0.4',
      },
    });
    await connectDatabase(mongoServer.getUri());
    await ensureModelIndexes();
  }, 180_000);

  afterAll(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
    if (uploadDir) {
      rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    await Promise.all([
      FoodModel.deleteMany({}),
      OrderModel.deleteMany({}),
      SessionModel.deleteMany({}),
      UserModel.deleteMany({}),
    ]);

    await seedAdminUser({
      email: 'admin@sappbite.local',
      password: 'AdminPassword123',
      name: 'SappBite Admin',
    });

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@sappbite.local',
      password: 'AdminPassword123',
    });
    expect(adminLogin.status).toBe(200);
    adminAccessToken = (adminLogin.body as { data: { accessToken: string } }).data.accessToken;

    const customerReg = await request(app).post('/api/v1/auth/register').send({
      name: 'Test Customer',
      email: 'customer@sappbite.local',
      password: 'CustomerPassword123',
    });
    expect(customerReg.status).toBe(201);
    const regData = (customerReg.body as { data: { accessToken: string; user: { id: string } } })
      .data;
    customerAccessToken = regData.accessToken;
    customerId = regData.user.id;
  });

  it('blocks unauthenticated and customer-role access to all admin food & upload endpoints', async () => {
    const fakeId = '65f0c1a9c4b0e1234567890a';
    const routes: Array<{ method: 'get' | 'post' | 'patch' | 'delete'; path: string }> = [
      { method: 'get', path: '/api/v1/admin/dashboard' },
      { method: 'get', path: '/api/v1/admin/foods' },
      { method: 'post', path: '/api/v1/admin/foods' },
      { method: 'patch', path: `/api/v1/admin/foods/${fakeId}` },
      { method: 'patch', path: `/api/v1/admin/foods/${fakeId}/availability` },
      { method: 'delete', path: `/api/v1/admin/foods/${fakeId}` },
      { method: 'post', path: '/api/v1/admin/uploads/food-image' },
    ];

    for (const route of routes) {
      const unauthRes = await request(app)[route.method](route.path);
      expect(unauthRes.status).toBe(401);

      const customerRes = await request(app)
        [route.method](route.path)
        .set('Authorization', `Bearer ${customerAccessToken}`);
      expect(customerRes.status).toBe(403);
    }
  });

  it('uploads valid PNG/JPEG, re-encodes to WebP with UUID key, serves safely, and rejects spoofed/oversized/traversal files', async () => {
    const pngBuffer = await createSamplePng(80, 60);
    const pngUpload = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', pngBuffer, { filename: '../../evil-name.png', contentType: 'image/png' });

    expect(pngUpload.status).toBe(201);
    const parsedPng = uploadedFoodImageResponseSchema.safeParse(pngUpload.body);
    expect(parsedPng.success).toBe(true);
    if (!parsedPng.success) {
      return;
    }

    const { imageKey, imageUrl } = parsedPng.data.data;
    expect(imageKey).toMatch(/^food-[0-9a-f-]{36}\.webp$/);
    expect(imageKey).not.toContain('evil');
    expect(existsSync(join(uploadDir, imageKey))).toBe(true);

    const served = await request(app).get(imageUrl);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(served.headers['content-security-policy']).toContain("default-src 'none'");

    const jpegBuffer = await createSampleJpeg(100, 100);
    const jpegUpload = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', jpegBuffer, { filename: 'dish.jpg', contentType: 'image/jpeg' });
    expect(jpegUpload.status).toBe(201);

    const webpBuffer = await createSampleWebp(90, 70);
    const webpUpload = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', webpBuffer, { filename: 'dish.webp', contentType: 'image/webp' });
    expect(webpUpload.status).toBe(201);
    const parsedWebp = uploadedFoodImageResponseSchema.safeParse(webpUpload.body);
    expect(parsedWebp.success).toBe(true);

    // Reject SVG spoofed as image/png
    const svgBuffer = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const svgRes = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', svgBuffer, { filename: 'spoof.png', contentType: 'image/png' });
    expect(svgRes.status).toBe(400);
    expect((svgRes.body as { error: { code: string } }).error.code).toBe(
      'UNSUPPORTED_IMAGE_FORMAT',
    );

    // Reject executable spoofed as image/jpeg
    const exeBuffer = Buffer.from('MZ\x90\x00\x03\x00\x00\x00fake-exe-payload');
    const exeRes = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', exeBuffer, { filename: 'photo.jpg', contentType: 'image/jpeg' });
    expect(exeRes.status).toBe(400);

    // Reject corrupt PNG magic bytes
    const corruptPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const corruptRes = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', corruptPng, { filename: 'corrupt.png', contentType: 'image/png' });
    expect(corruptRes.status).toBe(400);

    // Reject oversized file (> 32768 bytes)
    const oversized = Buffer.alloc(40_000, 0xff);
    const oversizedRes = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', oversized, { filename: 'huge.jpg', contentType: 'image/jpeg' });
    expect(oversizedRes.status).toBe(413);

    // Reject missing file
    const missingRes = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(missingRes.status).toBe(400);

    // Reject malformed multipart boundary with 400 instead of 500
    const malformedMultipart = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .set('Content-Type', 'multipart/form-data; boundary=broken-boundary')
      .send('not-a-valid-multipart-payload');
    expect(malformedMultipart.status).toBe(400);
    expect((malformedMultipart.body as { error: { code: string } }).error.code).toBe(
      'INVALID_UPLOAD_REQUEST',
    );

    // Reject path traversal & missing keys on GET
    const traversalRes = await request(app).get('/api/v1/uploads/foods/foo..bar.webp');
    expect(traversalRes.status).toBe(400);

    const encodedTraversalRes = await request(app).get(
      '/api/v1/uploads/foods/%2e%2e%2fsecret.webp',
    );
    expect([400, 404]).toContain(encodedTraversalRes.status);

    const missingImgRes = await request(app).get('/api/v1/uploads/foods/nonexistent.webp');
    expect(missingImgRes.status).toBe(404);
  });

  it('creates, lists, updates, toggles availability, archives ordered foods, and reports real dashboard stats', async () => {
    const img1 = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', await createSamplePng(), { filename: 'wrap.png', contentType: 'image/png' });
    const imageKey1 = (img1.body as { data: { imageKey: string } }).data.imageKey;

    const createRes = await request(app)
      .post('/api/v1/admin/foods')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        name: 'Smoked Paneer Wrap',
        description: 'Charred cottage cheese with mint chutney in a flaky wrap.',
        pricePaise: 24900,
        category: 'Rolls',
        imageKey: imageKey1,
      });

    expect(createRes.status).toBe(201);
    const createdParsed = foodDetailResponseSchema.safeParse(createRes.body);
    expect(createdParsed.success).toBe(true);
    if (!createdParsed.success) {
      return;
    }
    const food1 = createdParsed.data.data;
    expect(food1.slug).toBe('smoked-paneer-wrap');
    expect(food1.pricePaise).toBe(24900);

    // Duplicate slug returns 409
    const dupRes = await request(app)
      .post('/api/v1/admin/foods')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        name: 'Smoked Paneer Wrap',
        description: 'Duplicate slug attempt.',
        pricePaise: 25900,
        category: 'Rolls',
        imageKey: imageKey1,
      });
    expect(dupRes.status).toBe(409);

    // Toggle availability off
    const availOff = await request(app)
      .patch(`/api/v1/admin/foods/${food1.id}/availability`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ isAvailable: false });
    expect(availOff.status).toBe(200);
    expect((availOff.body as { data: { isAvailable: boolean } }).data.isAvailable).toBe(false);

    // Create an order referencing food1 so deleting it must archive instead of hard-delete
    await OrderModel.create({
      orderNumber: 'SB-2026-0001',
      userId: customerId,
      items: [
        {
          foodId: food1.id,
          name: food1.name,
          imageKey: food1.imageKey,
          unitPricePaise: food1.pricePaise,
          quantity: 2,
          lineTotalPaise: food1.pricePaise * 2,
        },
      ],
      deliveryAddress: {
        recipientName: 'Test Customer',
        email: 'customer@sappbite.local',
        phone: '+919876543210',
        addressLine1: '123 MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
      },
      pricing: {
        subtotalPaise: 49800,
        deliveryFeePaise: 4000,
        taxPaise: 2490,
        discountPaise: 0,
        totalPaise: 56290,
      },
      currency: 'INR',
      orderStatus: 'CONFIRMED',
      paymentStatus: 'SIMULATED_SUCCEEDED',
      isPaymentSimulated: true,
    });

    // Replace image on ordered food: old imageKey1 MUST be preserved for order snapshot!
    const img2 = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', await createSampleJpeg(), {
        filename: 'wrap2.jpg',
        contentType: 'image/jpeg',
      });
    const imageKey2 = (img2.body as { data: { imageKey: string } }).data.imageKey;

    const patchRes = await request(app)
      .patch(`/api/v1/admin/foods/${food1.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ imageKey: imageKey2, pricePaise: 26900 });
    expect(patchRes.status).toBe(200);
    expect(existsSync(join(uploadDir, imageKey1))).toBe(true);
    expect(existsSync(join(uploadDir, imageKey2))).toBe(true);

    // Delete ordered food -> soft-archived, hidden from public API, image preserved
    const archiveRes = await request(app)
      .delete(`/api/v1/admin/foods/${food1.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(archiveRes.status).toBe(200);
    const archiveParsed = deleteFoodResponseSchema.safeParse(archiveRes.body);
    expect(archiveParsed.success).toBe(true);
    if (archiveParsed.success) {
      expect(archiveParsed.data.data.action).toBe('archived');
      expect(archiveParsed.data.data.food.isActive).toBe(false);
      expect(archiveParsed.data.data.food.isAvailable).toBe(false);
    }
    expect(existsSync(join(uploadDir, imageKey2))).toBe(true);

    // Archived food cannot be marked available without restoring
    const archivedAvailRes = await request(app)
      .patch(`/api/v1/admin/foods/${food1.id}/availability`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ isAvailable: true });
    expect(archivedAvailRes.status).toBe(409);

    // Restoring archived food succeeds
    const restoreRes = await request(app)
      .patch(`/api/v1/admin/foods/${food1.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ isActive: true, isAvailable: true });
    expect(restoreRes.status).toBe(200);
    expect((restoreRes.body as { data: { isActive: boolean } }).data.isActive).toBe(true);

    // Re-archive so subsequent assertions on archivedFoods count stay consistent
    const reArchiveRes = await request(app)
      .delete(`/api/v1/admin/foods/${food1.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(reArchiveRes.status).toBe(200);

    // Public list excludes archived food
    const publicList = await request(app).get('/api/v1/foods');
    expect(publicList.status).toBe(200);
    expect((publicList.body as { data: { items: unknown[] } }).data.items).toHaveLength(0);

    // Admin list can filter archived foods
    const adminArchivedList = await request(app)
      .get('/api/v1/admin/foods?active=false')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(adminArchivedList.status).toBe(200);
    const adminListParsed = foodListResponseSchema.safeParse(adminArchivedList.body);
    expect(adminListParsed.success).toBe(true);
    if (adminListParsed.success) {
      expect(adminListParsed.data.data.items).toHaveLength(1);
    }

    // Unreferenced food is hard-deleted and its unreferenced image is cleaned up
    const img3 = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', await createSamplePng(), {
        filename: 'salad.png',
        contentType: 'image/png',
      });
    const imageKey3 = (img3.body as { data: { imageKey: string } }).data.imageKey;

    const createUnref = await request(app)
      .post('/api/v1/admin/foods')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        name: 'Temp Garden Salad',
        description: 'Fresh greens for delete test.',
        pricePaise: 15900,
        category: 'Salad',
        imageKey: imageKey3,
      });
    expect(createUnref.status).toBe(201);
    const unrefId = (createUnref.body as { data: { id: string } }).data.id;

    const deleteRes = await request(app)
      .delete(`/api/v1/admin/foods/${unrefId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(deleteRes.status).toBe(200);
    expect((deleteRes.body as { data: { action: string } }).data.action).toBe('deleted');
    expect(existsSync(join(uploadDir, imageKey3))).toBe(false);

    // Deleting an already-deleted food item returns 404 FOOD_NOT_FOUND
    const secondDeleteRes = await request(app)
      .delete(`/api/v1/admin/foods/${unrefId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(secondDeleteRes.status).toBe(404);

    // Dashboard returns real DB counts
    const dashRes = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(dashRes.status).toBe(200);
    const dashParsed = adminDashboardSummaryResponseSchema.safeParse(dashRes.body);
    expect(dashParsed.success).toBe(true);
    if (dashParsed.success) {
      expect(dashParsed.data.data.archivedFoods).toBe(1);
      expect(dashParsed.data.data.totalOrders).toBe(1);
      expect(dashParsed.data.data.pendingOrders).toBe(1);
      expect(dashParsed.data.data.totalSimulatedRevenuePaise).toBe(56290);
      expect(dashParsed.data.data.totalCustomers).toBe(1);
    }
  });

  it('supports conditional ETag 304 on uploaded images and returns zeroed dashboard stats on empty collections', async () => {
    const pngRes = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', await createSamplePng(), {
        filename: 'etag-test.png',
        contentType: 'image/png',
      });
    expect(pngRes.status).toBe(201);
    const imageUrl = (pngRes.body as { data: { imageUrl: string } }).data.imageUrl;

    const firstGet = await request(app).get(imageUrl);
    expect(firstGet.status).toBe(200);
    const etag = firstGet.headers['etag'];
    expect(typeof etag).toBe('string');

    const conditionalGet = await request(app).get(imageUrl).set('If-None-Match', String(etag));
    expect(conditionalGet.status).toBe(304);

    const multiEtagGet = await request(app)
      .get(imageUrl)
      .set('If-None-Match', `"stale-etag", W/${String(etag)}`);
    expect(multiEtagGet.status).toBe(304);

    const emptyDash = await request(app)
      .get('/api/v1/admin/dashboard')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(emptyDash.status).toBe(200);
    const parsed = adminDashboardSummaryResponseSchema.safeParse(emptyDash.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.data.totalFoods).toBe(0);
      expect(parsed.data.data.availableFoods).toBe(0);
      expect(parsed.data.data.unavailableFoods).toBe(0);
      expect(parsed.data.data.archivedFoods).toBe(0);
      expect(parsed.data.data.categoryCount).toBe(0);
      expect(parsed.data.data.totalOrders).toBe(0);
      expect(parsed.data.data.pendingOrders).toBe(0);
      expect(parsed.data.data.totalSimulatedRevenuePaise).toBe(0);
    }
  });

  it('prevents unauthenticated requests from exhausting the admin upload rate limit', async () => {
    for (let i = 0; i < 65; i += 1) {
      const unauthRes = await request(app).post('/api/v1/admin/uploads/food-image');
      expect(unauthRes.status).toBe(401);
    }

    const adminUpload = await request(app)
      .post('/api/v1/admin/uploads/food-image')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .attach('image', await createSamplePng(), {
        filename: 'still-allowed.png',
        contentType: 'image/png',
      });
    expect(adminUpload.status).toBe(201);
  });
});

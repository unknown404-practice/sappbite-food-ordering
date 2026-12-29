import {
  apiErrorResponseSchema,
  authMeResponseSchema,
  authSessionResponseSchema,
  logoutResponseSchema,
} from '@sappbite/contracts';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/infrastructure/database.js';
import {
  assertResourceOwnership,
  createRequireAuth,
  getAuthContext,
  requireRole,
} from '../src/middleware/auth.js';
import { getRequestId } from '../src/middleware/request-id.js';
import { SessionModel, UserModel } from '../src/models/index.js';
import { seedAdminUser } from '../src/seed/seed-admin.js';

function extractCookieValue(setCookieHeader: string[] | undefined, cookieName: string): string {
  const match = setCookieHeader?.find((cookie) => cookie.startsWith(`${cookieName}=`));
  if (!match) {
    return '';
  }
  const firstSegment = match.split(';')[0] ?? '';
  return firstSegment.slice(cookieName.length + 1);
}

describe('Auth API, session rotation, RBAC, IDOR, and rate limiting', () => {
  let mongoServer: MongoMemoryServer;

  const app = createApp({
    environment: 'test',
    authRateLimitMax: {
      register: 50,
      login: 50,
      refresh: 50,
    },
    registerExtraRoutes(expressApp, authConfig) {
      const requireAuth = createRequireAuth(authConfig);

      expressApp.get('/api/v1/test/admin-only', requireAuth, requireRole('admin'), (req, res) => {
        const auth = getAuthContext(req);
        res.status(200).json({
          success: true,
          data: { role: auth.role },
          meta: { requestId: getRequestId(res.locals) },
        });
      });

      expressApp.get(
        '/api/v1/test/orders/:ownerId',
        requireAuth,
        requireRole('customer', 'admin'),
        (req, res) => {
          const auth = getAuthContext(req);
          const ownerIdParam = req.params['ownerId'];
          const ownerId = typeof ownerIdParam === 'string' ? ownerIdParam : '';
          assertResourceOwnership(auth, ownerId, { allowAdmin: true });
          res.status(200).json({
            success: true,
            data: { ownerId },
            meta: { requestId: getRequestId(res.locals) },
          });
        },
      );
    },
  });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create({
      binary: { version: '8.0.4' },
    });
    await connectDatabase(mongoServer.getUri());
    await UserModel.createIndexes();
    await SessionModel.createIndexes();
  }, 180_000);

  afterAll(async () => {
    await disconnectDatabase();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await SessionModel.deleteMany({});
    await UserModel.deleteMany({});
  });

  it('registers a customer, accesses /me, rotates refresh cookie, and logs out', async () => {
    const registerRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Alice Customer',
      email: '  Alice.Test@Example.COM ',
      password: 'Password123',
      phone: '+919876543210',
    });

    expect(registerRes.status).toBe(201);
    const parsedRegister = authSessionResponseSchema.safeParse(registerRes.body);
    expect(parsedRegister.success).toBe(true);
    if (!parsedRegister.success) return;

    expect(parsedRegister.data.data.user.email).toBe('alice.test@example.com');
    expect(parsedRegister.data.data.user.role).toBe('customer');
    expect(Reflect.get(parsedRegister.data.data.user, 'passwordHash')).toBeUndefined();

    const setCookies = registerRes.headers['set-cookie'] as unknown as string[] | undefined;
    const refreshCookie1 = extractCookieValue(setCookies, 'sappbite_refresh');
    expect(refreshCookie1.length).toBeGreaterThan(20);
    expect(setCookies?.some((c) => c.includes('HttpOnly'))).toBe(true);

    // Access /auth/me with Bearer token
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${parsedRegister.data.data.accessToken}`);
    expect(meRes.status).toBe(200);
    const parsedMe = authMeResponseSchema.safeParse(meRes.body);
    expect(parsedMe.success).toBe(true);

    // Refresh session -> rotates refresh token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${refreshCookie1}`]);
    expect(refreshRes.status).toBe(200);
    const refreshCookies = refreshRes.headers['set-cookie'] as unknown as string[] | undefined;
    const refreshCookie2 = extractCookieValue(refreshCookies, 'sappbite_refresh');
    expect(refreshCookie2.length).toBeGreaterThan(20);
    expect(refreshCookie2).not.toBe(refreshCookie1);

    // Logout -> revokes session and clears cookie
    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', [`sappbite_refresh=${refreshCookie2}`]);
    expect(logoutRes.status).toBe(200);
    expect(logoutResponseSchema.safeParse(logoutRes.body).success).toBe(true);

    // Refresh after logout fails
    const afterLogoutRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${refreshCookie2}`]);
    expect(afterLogoutRes.status).toBe(401);
  });

  it('rejects duplicate email registration, role injection, and invalid credentials', async () => {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123',
    });

    const dupRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Alice Two',
      email: 'ALICE@example.com',
      password: 'Password123',
    });
    expect(dupRes.status).toBe(409);
    const parsedDup = apiErrorResponseSchema.safeParse(dupRes.body);
    expect(parsedDup.success).toBe(true);
    if (parsedDup.success) {
      expect(parsedDup.data.error.code).toBe('EMAIL_ALREADY_EXISTS');
    }

    // Role injection rejected
    const roleInjectRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Mallory',
      email: 'mallory@example.com',
      password: 'Password123',
      role: 'admin',
    });
    expect(roleInjectRes.status).toBe(400);

    // Wrong password & unknown email return identical generic 401
    const wrongPassRes = await request(app).post('/api/v1/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword123',
    });
    const unknownEmailRes = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@example.com',
      password: 'WrongPassword123',
    });
    expect(wrongPassRes.status).toBe(401);
    expect(unknownEmailRes.status).toBe(401);
    const wrongPassBody = apiErrorResponseSchema.parse(wrongPassRes.body);
    const unknownEmailBody = apiErrorResponseSchema.parse(unknownEmailRes.body);
    expect(wrongPassBody.error.message).toBe(unknownEmailBody.error.message);
  });

  it('detects refresh token reuse and revokes all user sessions', async () => {
    const registerRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Reuse Target',
      email: 'reuse@example.com',
      password: 'Password123',
    });
    const cookie1 = extractCookieValue(
      registerRes.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_refresh',
    );

    const rotateRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${cookie1}`]);
    expect(rotateRes.status).toBe(200);
    const cookie2 = extractCookieValue(
      rotateRes.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_refresh',
    );

    // Age the revoked session past the 10s rotation grace window before replaying cookie1
    await SessionModel.updateMany(
      { replacedBySessionId: { $exists: true } },
      { $set: { revokedAt: new Date(Date.now() - 15_000) } },
    );

    // Replay old cookie1 after grace window -> triggers reuse detection
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${cookie1}`]);
    expect(replayRes.status).toBe(401);
    expect(apiErrorResponseSchema.parse(replayRes.body).error.code).toBe('SESSION_REVOKED');

    // Legitimate cookie2 is now also revoked
    const victimRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${cookie2}`]);
    expect(victimRes.status).toBe(401);
  });

  it('enforces RBAC, resource ownership (IDOR/BOLA), and guarded admin bootstrap', async () => {
    const custARes = await request(app).post('/api/v1/auth/register').send({
      name: 'Customer A',
      email: 'cust-a@example.com',
      password: 'Password123',
    });
    const custBRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Customer B',
      email: 'cust-b@example.com',
      password: 'Password123',
    });

    const custASession = authSessionResponseSchema.parse(custARes.body).data;
    const custBSession = authSessionResponseSchema.parse(custBRes.body).data;
    const custAToken = custASession.accessToken;
    const custAId = custASession.user.id;
    const custBId = custBSession.user.id;

    // Unauthenticated -> 401
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/test/admin-only')).status).toBe(401);

    // Customer -> admin route -> 403
    const custToAdmin = await request(app)
      .get('/api/v1/test/admin-only')
      .set('Authorization', `Bearer ${custAToken}`);
    expect(custToAdmin.status).toBe(403);

    // IDOR: Customer A cannot access Customer B's resource -> 403
    const idorRes = await request(app)
      .get(`/api/v1/test/orders/${custBId}`)
      .set('Authorization', `Bearer ${custAToken}`);
    expect(idorRes.status).toBe(403);

    // Customer A can access own resource -> 200
    const ownRes = await request(app)
      .get(`/api/v1/test/orders/${custAId}`)
      .set('Authorization', `Bearer ${custAToken}`);
    expect(ownRes.status).toBe(200);

    // Guarded admin seed
    const seed1 = await seedAdminUser({
      email: 'admin@sappbite.local',
      password: 'AdminPassword123',
    });
    expect(seed1.created).toBe(true);
    const seed2 = await seedAdminUser({
      email: 'admin@sappbite.local',
      password: 'AdminPassword123',
    });
    expect(seed2.created).toBe(false);

    // Refuses to escalate existing customer
    await expect(
      seedAdminUser({ email: 'cust-a@example.com', password: 'AdminPassword123' }),
    ).rejects.toThrow('refusing to escalate');

    // Admin login -> accesses admin route -> 200
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@sappbite.local',
      password: 'AdminPassword123',
    });
    expect(adminLogin.status).toBe(200);
    const adminSession = authSessionResponseSchema.parse(adminLogin.body).data;
    expect(adminSession.user.role).toBe('admin');

    const adminToAdmin = await request(app)
      .get('/api/v1/test/admin-only')
      .set('Authorization', `Bearer ${adminSession.accessToken}`);
    expect(adminToAdmin.status).toBe(200);

    // Admin can access customer resource when allowAdmin: true
    const adminToOrder = await request(app)
      .get(`/api/v1/test/orders/${custAId}`)
      .set('Authorization', `Bearer ${adminSession.accessToken}`);
    expect(adminToOrder.status).toBe(200);
  });

  it('rejects deactivated users, expired sessions, malformed Bearer headers, and invalid seed inputs', async () => {
    const regRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Deactivate Me',
      email: 'deactivate@example.com',
      password: 'Password123',
    });
    expect(regRes.status).toBe(201);
    const session = authSessionResponseSchema.parse(regRes.body).data;
    const cookie = extractCookieValue(
      regRes.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_refresh',
    );

    // Malformed Authorization headers -> 401
    expect(
      (await request(app).get('/api/v1/auth/me').set('Authorization', 'Basic abc')).status,
    ).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer')).status).toBe(
      401,
    );
    expect(
      (await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer a b')).status,
    ).toBe(401);

    // Deactivate user -> login, /me, and /refresh all fail with 401
    await UserModel.updateOne({ _id: session.user.id }, { $set: { isActive: false } });

    const deactivatedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'deactivate@example.com',
      password: 'Password123',
    });
    expect(deactivatedLogin.status).toBe(401);

    const deactivatedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${session.accessToken}`);
    expect(deactivatedMe.status).toBe(401);

    const deactivatedRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${cookie}`]);
    expect(deactivatedRefresh.status).toBe(401);

    // Expired refresh session -> 401 SESSION_EXPIRED
    const reg2 = await request(app).post('/api/v1/auth/register').send({
      name: 'Expired Session',
      email: 'expired@example.com',
      password: 'Password123',
    });
    const reg2Data = authSessionResponseSchema.parse(reg2.body).data;
    const cookie2 = extractCookieValue(
      reg2.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_refresh',
    );
    await SessionModel.updateMany(
      { userId: reg2Data.user.id },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );

    const expiredRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${cookie2}`]);
    expect(expiredRefresh.status).toBe(401);
    expect(apiErrorResponseSchema.parse(expiredRefresh.body).error.code).toBe('SESSION_EXPIRED');

    // Guarded admin seed rejects invalid email and weak password
    await expect(
      seedAdminUser({ email: 'not-an-email', password: 'AdminPassword123' }),
    ).rejects.toThrow('SEED_ADMIN_EMAIL is invalid');
    await expect(
      seedAdminUser({ email: 'valid-admin@sappbite.local', password: 'weak' }),
    ).rejects.toThrow('SEED_ADMIN_PASSWORD does not meet password policy');
  });

  it('rate-limits auth endpoints with 429 and Retry-After header', async () => {
    const limitedApp = createApp({
      environment: 'test',
      authRateLimitMax: { login: 2 },
    });

    await request(limitedApp).post('/api/v1/auth/login').send({
      email: 'nobody@example.com',
      password: 'Password123',
    });
    await request(limitedApp).post('/api/v1/auth/login').send({
      email: 'nobody@example.com',
      password: 'Password123',
    });
    const third = await request(limitedApp).post('/api/v1/auth/login').send({
      email: 'nobody@example.com',
      password: 'Password123',
    });

    expect(third.status).toBe(429);
    expect(third.headers['retry-after']).toBeDefined();
    expect(apiErrorResponseSchema.parse(third.body).error.code).toBe('RATE_LIMIT_EXCEEDED');

    const logoutLimitedApp = createApp({
      environment: 'test',
      authRateLimitMax: { logout: 1 },
    });
    const firstLogout = await request(logoutLimitedApp).post('/api/v1/auth/logout');
    expect(firstLogout.status).toBe(200);
    const secondLogout = await request(logoutLimitedApp).post('/api/v1/auth/logout');
    expect(secondLogout.status).toBe(429);
  });

  it('allows loopback counterpart origins in development mode while blocking untrusted origins', async () => {
    const devApp = createApp({
      environment: 'development',
      allowedOrigins: ['http://localhost:5174', 'http://localhost:5175'],
      auth: {
        accessSecret: 'dev-test-access-secret-minimum-32-chars',
        issuer: 'sappbite-api',
        audience: 'sappbite-clients',
        accessTtlSeconds: 900,
        refreshSecret: 'dev-test-refresh-secret-minimum-32-chars',
        refreshTtlDays: 7,
      },
    });

    const allowedLoopback = await request(devApp)
      .get('/api/v1/health')
      .set('Origin', 'http://127.0.0.1:5175');
    expect(allowedLoopback.status).toBe(200);
    expect(allowedLoopback.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5175');

    const denied = await request(devApp).get('/api/v1/health').set('Origin', 'http://evil.example');
    expect(denied.status).toBe(403);
  });

  it('isolates storefront and admin refresh cookies via X-SappBite-Portal', async () => {
    const adminRes = await request(app)
      .post('/api/v1/auth/register')
      .set('X-SappBite-Portal', 'storefront')
      .send({
        name: 'Storefront User',
        email: 'portal-storefront@example.com',
        password: 'StrongPassword123',
      });
    expect(adminRes.status).toBe(201);
    const sfCookies = adminRes.headers['set-cookie'];
    expect(Array.isArray(sfCookies) ? sfCookies.join(';') : sfCookies).toContain(
      'sappbite_refresh=',
    );

    const adminLoginRes = await request(app)
      .post('/api/v1/auth/register')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'Second Portal User',
        email: 'portal-admin@example.com',
        password: 'StrongPassword123',
      });
    expect(adminLoginRes.status).toBe(201);
    const admCookies = adminLoginRes.headers['set-cookie'];
    expect(Array.isArray(admCookies) ? admCookies.join(';') : admCookies).toContain(
      'sappbite_admin_refresh=',
    );
  });

  it('sets no-store cache headers on auth/authenticated responses and matches exact admin origin for cookies', async () => {
    const prodLikeApp = createApp({
      environment: 'test',
      allowedOrigins: ['https://shop.sappbite.test', 'https://admin.sappbite.test'],
      authRateLimitMax: { register: 50, login: 50, refresh: 50, logout: 50 },
    });

    const regRes = await request(prodLikeApp)
      .post('/api/v1/auth/register')
      .set('Origin', 'https://admin.sappbite.test')
      .send({
        name: 'Origin Admin Cookie Test',
        email: 'origin-admin@example.com',
        password: 'StrongPassword123',
      });
    expect(regRes.status).toBe(201);
    expect(regRes.headers['cache-control']).toBe('no-store');
    expect(regRes.headers['pragma']).toBe('no-cache');
    const cookies = regRes.headers['set-cookie'];
    expect(Array.isArray(cookies) ? cookies.join(';') : cookies).toContain(
      'sappbite_admin_refresh=',
    );

    const parsed = authSessionResponseSchema.parse(regRes.body);
    const meRes = await request(prodLikeApp)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${parsed.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.headers['cache-control']).toBe('no-store');
    expect(meRes.headers['pragma']).toBe('no-cache');
  });

  it('registers an admin via /auth/admin/register, issues portal-scoped cookie, and enforces validation & rate limits', async () => {
    const regRes = await request(app)
      .post('/api/v1/auth/admin/register')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'New Support Admin',
        email: '  New.Admin@SappBite.COM ',
        password: 'AdminPassword123',
      });

    expect(regRes.status).toBe(201);
    expect(regRes.headers['cache-control']).toBe('no-store');
    expect(regRes.headers['pragma']).toBe('no-cache');

    const parsed = authSessionResponseSchema.safeParse(regRes.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(parsed.data.data.user.email).toBe('new.admin@sappbite.com');
    expect(parsed.data.data.user.name).toBe('New Support Admin');
    expect(parsed.data.data.user.role).toBe('admin');
    expect(Reflect.get(parsed.data.data.user, 'passwordHash')).toBeUndefined();

    const setCookies = regRes.headers['set-cookie'] as unknown as string[] | undefined;
    const adminCookie = extractCookieValue(setCookies, 'sappbite_admin_refresh');
    expect(adminCookie.length).toBeGreaterThan(20);
    expect(setCookies?.some((c) => c.includes('HttpOnly'))).toBe(true);

    // Can access admin-only route immediately with returned accessToken
    const adminRouteRes = await request(app)
      .get('/api/v1/test/admin-only')
      .set('Authorization', `Bearer ${parsed.data.data.accessToken}`);
    expect(adminRouteRes.status).toBe(200);

    // Can rotate refresh token using admin portal cookie
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-SappBite-Portal', 'admin')
      .set('Cookie', [`sappbite_admin_refresh=${adminCookie}`]);
    expect(refreshRes.status).toBe(200);
    const rotatedCookie = extractCookieValue(
      refreshRes.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_admin_refresh',
    );
    expect(rotatedCookie.length).toBeGreaterThan(20);
    expect(rotatedCookie).not.toBe(adminCookie);

    // Duplicate email -> 409
    const dupRes = await request(app)
      .post('/api/v1/auth/admin/register')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'Duplicate Admin',
        email: 'new.admin@sappbite.com',
        password: 'AdminPassword123',
      });
    expect(dupRes.status).toBe(409);
    expect(apiErrorResponseSchema.parse(dupRes.body).error.code).toBe('EMAIL_ALREADY_EXISTS');

    // Client-supplied role field rejected (strict schema)
    const roleInjectRes = await request(app)
      .post('/api/v1/auth/admin/register')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'Role Inject',
        email: 'role-inject@sappbite.com',
        password: 'AdminPassword123',
        role: 'customer',
      });
    expect(roleInjectRes.status).toBe(400);

    // Weak password rejected
    const weakPassRes = await request(app)
      .post('/api/v1/auth/admin/register')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'Weak Pass',
        email: 'weak@sappbite.com',
        password: 'weak',
      });
    expect(weakPassRes.status).toBe(400);

    // Rate limiting on /auth/admin/register
    const limitedApp = createApp({
      environment: 'test',
      authRateLimitMax: { register: 1 },
    });
    const first = await request(limitedApp)
      .post('/api/v1/auth/admin/register')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'First Admin',
        email: 'rate1@sappbite.com',
        password: 'AdminPassword123',
      });
    expect(first.status).toBe(201);
    const second = await request(limitedApp)
      .post('/api/v1/auth/admin/register')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'Second Admin',
        email: 'rate2@sappbite.com',
        password: 'AdminPassword123',
      });
    expect(second.status).toBe(429);
    expect(second.headers['retry-after']).toBeDefined();
    expect(apiErrorResponseSchema.parse(second.body).error.code).toBe('RATE_LIMIT_EXCEEDED');
  });

  it('blocks cross-portal X-SappBite-Portal mismatches and untrusted Referer CSRF on cookie auth routes', async () => {
    const prodLikeApp = createApp({
      environment: 'test',
      allowedOrigins: ['https://shop.sappbite.test', 'https://admin.sappbite.test'],
      authRateLimitMax: { register: 50, login: 50, refresh: 50, logout: 50 },
    });

    // Storefront origin claiming admin portal -> 403 PORTAL_ORIGIN_MISMATCH
    const sfAsAdmin = await request(prodLikeApp)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://shop.sappbite.test')
      .set('X-SappBite-Portal', 'admin');
    expect(sfAsAdmin.status).toBe(403);
    expect(apiErrorResponseSchema.parse(sfAsAdmin.body).error.code).toBe('PORTAL_ORIGIN_MISMATCH');

    // Admin origin claiming storefront portal -> 403 PORTAL_ORIGIN_MISMATCH
    const adminAsSf = await request(prodLikeApp)
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://admin.sappbite.test')
      .set('X-SappBite-Portal', 'storefront');
    expect(adminAsSf.status).toBe(403);
    expect(apiErrorResponseSchema.parse(adminAsSf.body).error.code).toBe('PORTAL_ORIGIN_MISMATCH');

    // Untrusted Referer without Origin on /auth/refresh & /auth/logout -> 403 CSRF_ORIGIN_DENIED
    const badRefererRefresh = await request(prodLikeApp)
      .post('/api/v1/auth/refresh')
      .set('Referer', 'https://evil.example/csrf.html');
    expect(badRefererRefresh.status).toBe(403);
    expect(apiErrorResponseSchema.parse(badRefererRefresh.body).error.code).toBe(
      'CSRF_ORIGIN_DENIED',
    );

    const badRefererLogout = await request(prodLikeApp)
      .post('/api/v1/auth/logout')
      .set('Referer', 'not-a-valid-url');
    expect(badRefererLogout.status).toBe(403);
    expect(apiErrorResponseSchema.parse(badRefererLogout.body).error.code).toBe(
      'CSRF_ORIGIN_DENIED',
    );

    // Trusted Referer without Origin is allowed on /auth/logout
    const trustedRefererLogout = await request(prodLikeApp)
      .post('/api/v1/auth/logout')
      .set('Referer', 'https://shop.sappbite.test/account');
    expect(trustedRefererLogout.status).toBe(200);

    // PORTAL_ORIGIN_MISMATCH on /auth/register, /auth/admin/register, and /auth/login rejects before creating users/sessions
    const userCountBefore = await UserModel.countDocuments({});
    const sessionCountBefore = await SessionModel.countDocuments({});

    const badRegPortal = await request(prodLikeApp)
      .post('/api/v1/auth/register')
      .set('Origin', 'https://admin.sappbite.test')
      .set('X-SappBite-Portal', 'storefront')
      .send({
        name: 'Mismatch Customer',
        email: 'mismatch-cust@example.com',
        password: 'StrongPassword123',
      });
    expect(badRegPortal.status).toBe(403);
    expect(apiErrorResponseSchema.parse(badRegPortal.body).error.code).toBe(
      'PORTAL_ORIGIN_MISMATCH',
    );

    const badAdminRegPortal = await request(prodLikeApp)
      .post('/api/v1/auth/admin/register')
      .set('Origin', 'https://shop.sappbite.test')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'Mismatch Admin',
        email: 'mismatch-admin@example.com',
        password: 'StrongPassword123',
      });
    expect(badAdminRegPortal.status).toBe(403);
    expect(apiErrorResponseSchema.parse(badAdminRegPortal.body).error.code).toBe(
      'PORTAL_ORIGIN_MISMATCH',
    );

    const badLoginPortal = await request(prodLikeApp)
      .post('/api/v1/auth/login')
      .set('Origin', 'https://shop.sappbite.test')
      .set('X-SappBite-Portal', 'admin')
      .send({
        email: 'origin-admin@example.com',
        password: 'StrongPassword123',
      });
    expect(badLoginPortal.status).toBe(403);
    expect(apiErrorResponseSchema.parse(badLoginPortal.body).error.code).toBe(
      'PORTAL_ORIGIN_MISMATCH',
    );

    expect(await UserModel.countDocuments({})).toBe(userCountBefore);
    expect(await SessionModel.countDocuments({})).toBe(sessionCountBefore);
  });

  it('disables self-service /auth/admin/register in production by default', async () => {
    const prodApp = createApp({
      environment: 'production',
      allowedOrigins: ['https://shop.sappbite.test', 'https://admin.sappbite.test'],
      auth: {
        accessSecret: 'prod-test-access-secret-min-32-characters',
        issuer: 'sappbite-api',
        audience: 'sappbite-clients',
        accessTtlSeconds: 900,
        refreshSecret: 'prod-test-refresh-secret-min-32-characters',
        refreshTtlDays: 7,
      },
    });

    const res = await request(prodApp)
      .post('/api/v1/auth/admin/register')
      .set('Origin', 'https://admin.sappbite.test')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'Blocked Prod Admin',
        email: 'blocked-prod-admin@example.com',
        password: 'StrongPassword123',
      });

    expect(res.status).toBe(403);
    expect(apiErrorResponseSchema.parse(res.body).error.code).toBe('ADMIN_REGISTRATION_DISABLED');
    expect(
      await UserModel.exists({ emailNormalized: 'blocked-prod-admin@example.com' }),
    ).toBeNull();
  });

  it('BUG-01: logout does not emit Clear-Site-Data and preserves sibling portal cookie', async () => {
    const custReg = await request(app)
      .post('/api/v1/auth/register')
      .set('X-SappBite-Portal', 'storefront')
      .send({
        name: 'Portal Customer',
        email: 'portal-cust@example.com',
        password: 'StrongPassword123',
      });
    expect(custReg.status).toBe(201);
    const custCookie = extractCookieValue(
      custReg.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_refresh',
    );

    const adminReg = await request(app)
      .post('/api/v1/auth/admin/register')
      .set('X-SappBite-Portal', 'admin')
      .send({
        name: 'Portal Admin',
        email: 'portal-admin@example.com',
        password: 'StrongPassword123',
      });
    expect(adminReg.status).toBe(201);
    const adminCookie = extractCookieValue(
      adminReg.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_admin_refresh',
    );

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('X-SappBite-Portal', 'storefront')
      .set('Cookie', [`sappbite_refresh=${custCookie}`, `sappbite_admin_refresh=${adminCookie}`]);

    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers['clear-site-data']).toBeUndefined();

    // Admin session remains valid
    const adminRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-SappBite-Portal', 'admin')
      .set('Cookie', [`sappbite_admin_refresh=${adminCookie}`]);
    expect(adminRefresh.status).toBe(200);
  });

  it('BUG-02: concurrent refresh within grace window does not revoke replacement session', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Grace User',
      email: 'grace-user@example.com',
      password: 'StrongPassword123',
    });
    const cookie1 = extractCookieValue(
      reg.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_refresh',
    );

    const firstRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${cookie1}`]);
    expect(firstRefresh.status).toBe(200);
    const cookie2 = extractCookieValue(
      firstRefresh.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_refresh',
    );

    // Second concurrent tab retries with cookie1 within 10s grace window
    const staleRetry = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${cookie1}`]);
    expect(staleRetry.status).toBe(401);
    expect(apiErrorResponseSchema.parse(staleRetry.body).error.code).toBe('SESSION_EXPIRED');

    // Replacement session cookie2 must still be valid
    const nextRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`sappbite_refresh=${cookie2}`]);
    expect(nextRefresh.status).toBe(200);
  });

  it('BUG-04 & BUG-05: enforces production CSRF origin/portal checks and locks down dev admin registration', async () => {
    const prodApp = createApp({
      environment: 'production',
      allowedOrigins: ['https://shop.sappbite.test', 'https://admin.sappbite.test'],
      auth: {
        accessSecret: 'prod-test-access-secret-min-32-characters',
        issuer: 'sappbite-api',
        audience: 'sappbite-clients',
        accessTtlSeconds: 900,
        refreshSecret: 'prod-test-refresh-secret-min-32-characters',
        refreshTtlDays: 7,
      },
    });

    const missingHeaders = await request(prodApp).post('/api/v1/auth/refresh');
    expect(missingHeaders.status).toBe(403);
    expect(apiErrorResponseSchema.parse(missingHeaders.body).error.code).toBe('CSRF_ORIGIN_DENIED');

    const devApp = createApp({
      environment: 'development',
      adminRegistrationInviteSecret: 'super-secret-invite-key-1234',
      auth: {
        accessSecret: 'dev-test-access-secret-min-32-characters',
        issuer: 'sappbite-api',
        audience: 'sappbite-clients',
        accessTtlSeconds: 900,
        refreshSecret: 'dev-test-refresh-secret-min-32-characters',
        refreshTtlDays: 7,
      },
    });

    const blockedDevAdmin = await request(devApp).post('/api/v1/auth/admin/register').send({
      name: 'Dev Admin',
      email: 'dev-admin@example.com',
      password: 'StrongPassword123',
    });
    expect(blockedDevAdmin.status).toBe(403);
    expect(apiErrorResponseSchema.parse(blockedDevAdmin.body).error.code).toBe(
      'ADMIN_REGISTRATION_DISABLED',
    );

    const invitedDevAdmin = await request(devApp)
      .post('/api/v1/auth/admin/register')
      .set('x-admin-invite-secret', 'super-secret-invite-key-1234')
      .send({
        name: 'Dev Admin',
        email: 'dev-admin@example.com',
        password: 'StrongPassword123',
      });
    expect(invitedDevAdmin.status).toBe(201);
  });

  it('BUG-15: revokes access token immediately upon logout', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Revoke Token User',
      email: 'revoke-me@example.com',
      password: 'StrongPassword123',
    });
    expect(reg.status).toBe(201);
    const accessToken = authSessionResponseSchema.parse(reg.body).data.accessToken;
    const refreshCookie = extractCookieValue(
      reg.headers['set-cookie'] as unknown as string[] | undefined,
      'sappbite_refresh',
    );

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', [`sappbite_refresh=${refreshCookie}`]);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meAfterLogout.status).toBe(401);
  });
});

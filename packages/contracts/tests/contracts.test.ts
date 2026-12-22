import { describe, expect, it } from 'vitest';
import {
  apiErrorResponseSchema,
  authMeResponseSchema,
  authSessionResponseSchema,
  FOOD_CATEGORIES,
  foodDetailResponseSchema,
  foodListQuerySchema,
  foodListResponseSchema,
  healthResponseSchema,
  loginRequestSchema,
  logoutResponseSchema,
  normalizeEmail,
  PAYMENT_MODE,
  readinessResponseSchema,
  registerRequestSchema,
  SIMULATION_NOTICE,
  SIMULATION_PROVIDER,
} from '../src/index.js';

describe('@sappbite/contracts', () => {
  it('exposes the mandatory simulation constants and 8 food categories', () => {
    expect(PAYMENT_MODE).toBe('SIMULATION_ONLY');
    expect(SIMULATION_PROVIDER).toBe('SAPPBITE_INTERNAL_SIMULATOR');
    expect(SIMULATION_NOTICE).toContain('NO MONEY IS MOVED');
    expect(FOOD_CATEGORIES).toHaveLength(8);
    expect(FOOD_CATEGORIES).toEqual(
      expect.arrayContaining(['Salad', 'Rolls', 'Dessert', 'Pasta', 'Noodles']),
    );
  });

  it('validates a compliant health response envelope', () => {
    const parsed = healthResponseSchema.safeParse({
      success: true,
      data: {
        status: 'ok',
        service: 'sappbite-api',
        version: '0.1.0',
        timestamp: '2026-12-20T00:00:00.000Z',
        uptimeSeconds: 1.5,
        environment: 'test',
        paymentMode: 'SIMULATION_ONLY',
      },
      meta: {
        requestId: 'req_123',
      },
    });

    expect(parsed.success).toBe(true);
  });

  it('validates a compliant readiness response envelope', () => {
    const parsed = readinessResponseSchema.safeParse({
      success: true,
      data: {
        status: 'ready',
        service: 'sappbite-api',
        version: '0.1.0',
        timestamp: '2026-12-22T00:00:00.000Z',
        uptimeSeconds: 4.2,
        environment: 'test',
        paymentMode: 'SIMULATION_ONLY',
        checks: {
          database: 'connected',
        },
      },
      meta: {
        requestId: 'req_ready_1',
      },
    });

    expect(parsed.success).toBe(true);
  });

  it.each([
    {
      name: 'malformed timestamp',
      overrides: { timestamp: 'not-a-timestamp' },
    },
    {
      name: 'non-UTC offset timestamp',
      overrides: { timestamp: '2026-12-20T12:00:00+05:30' },
    },
    {
      name: 'timestamp missing timezone',
      overrides: { timestamp: '2026-12-20T12:00:00' },
    },
    {
      name: 'negative uptime',
      overrides: { uptimeSeconds: -1 },
    },
    {
      name: 'unknown payment mode',
      overrides: { paymentMode: 'LIVE_STRIPE' },
    },
  ])('rejects invalid health payload: $name', ({ overrides }) => {
    const parsed = healthResponseSchema.safeParse({
      success: true,
      data: {
        status: 'ok',
        service: 'sappbite-api',
        version: '0.1.0',
        timestamp: '2026-12-20T00:00:00.000Z',
        uptimeSeconds: 1.5,
        environment: 'test',
        paymentMode: 'SIMULATION_ONLY',
        ...overrides,
      },
      meta: {
        requestId: 'req_123',
      },
    });

    expect(parsed.success).toBe(false);
  });

  it('validates food list query defaults and rejects out-of-bounds pagination', () => {
    const defaults = foodListQuerySchema.parse({});
    expect(defaults.page).toBe(1);
    expect(defaults.pageSize).toBe(12);

    expect(foodListQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(foodListQuerySchema.safeParse({ pageSize: '51' }).success).toBe(false);
    expect(foodListQuerySchema.safeParse({ category: 'Unknown' }).success).toBe(false);
  });

  it('validates food list and detail DTO envelopes with integer paise prices', () => {
    const food = {
      id: '65a000000000000000000001',
      name: 'Greek Garden Salad',
      slug: 'greek-garden-salad',
      description: 'Crisp greens with olives and herb dressing.',
      pricePaise: 24900,
      category: 'Salad' as const,
      imageKey: 'salad-greek-garden',
      isAvailable: true,
      isActive: true,
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };

    expect(
      foodDetailResponseSchema.safeParse({
        success: true,
        data: food,
        meta: { requestId: 'req_1' },
      }).success,
    ).toBe(true);
    expect(
      foodListResponseSchema.safeParse({
        success: true,
        data: {
          items: [food],
          pagination: {
            page: 1,
            pageSize: 12,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
        meta: { requestId: 'req_2' },
      }).success,
    ).toBe(true);
  });

  it('validates a standard error envelope', () => {
    const parsed = apiErrorResponseSchema.safeParse({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Please check the submitted fields.',
        fields: {
          email: ['Invalid email address'],
        },
      },
      meta: {
        requestId: 'req_456',
      },
    });

    expect(parsed.success).toBe(true);
  });

  it('normalizes emails and enforces registration password policy and strict fields', () => {
    expect(normalizeEmail('  Alice.Dev@Example.COM ')).toBe('alice.dev@example.com');

    const validRegister = registerRequestSchema.safeParse({
      name: '  Alice   ',
      email: '  Alice@Example.COM ',
      password: 'Password123',
      phone: '+919876543210',
    });
    expect(validRegister.success).toBe(true);
    if (validRegister.success) {
      expect(validRegister.data.name).toBe('Alice');
      expect(validRegister.data.email).toBe('alice@example.com');
    }

    // Rejects unknown role injection on registration
    expect(
      registerRequestSchema.safeParse({
        name: 'Mallory',
        email: 'mallory@example.com',
        password: 'Password123',
        role: 'admin',
      }).success,
    ).toBe(false);

    // Rejects weak passwords
    expect(
      registerRequestSchema.safeParse({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'short',
      }).success,
    ).toBe(false);
    expect(
      registerRequestSchema.safeParse({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'alllowercase1',
      }).success,
    ).toBe(false);
    expect(
      registerRequestSchema.safeParse({
        name: 'Bob',
        email: 'bob@example.com',
        password: 'NoDigitsHere',
      }).success,
    ).toBe(false);

    const validLogin = loginRequestSchema.safeParse({
      email: '  ADMIN@EXAMPLE.COM ',
      password: 'any-non-empty-password',
    });
    expect(validLogin.success).toBe(true);
    if (validLogin.success) {
      expect(validLogin.data.email).toBe('admin@example.com');
    }
  });

  it('validates auth session, me, and logout envelopes', () => {
    const user = {
      id: '65a000000000000000000010',
      name: 'Alice',
      email: 'alice@example.com',
      role: 'customer' as const,
      isActive: true,
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };

    expect(
      authSessionResponseSchema.safeParse({
        success: true,
        data: { user, accessToken: 'header.payload.sig', expiresInSeconds: 900 },
        meta: { requestId: 'req_auth_1' },
      }).success,
    ).toBe(true);

    expect(
      authMeResponseSchema.safeParse({
        success: true,
        data: { user },
        meta: { requestId: 'req_auth_2' },
      }).success,
    ).toBe(true);

    expect(
      logoutResponseSchema.safeParse({
        success: true,
        data: { loggedOut: true },
        meta: { requestId: 'req_auth_3' },
      }).success,
    ).toBe(true);
  });
});

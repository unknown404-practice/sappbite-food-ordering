import { describe, expect, it } from 'vitest';
import {
  addCartItemRequestSchema,
  adminDashboardSummaryResponseSchema,
  adminFoodListQuerySchema,
  adminOrderListQuerySchema,
  apiErrorResponseSchema,
  authMeResponseSchema,
  authSessionResponseSchema,
  CART_MAX_ITEM_QUANTITY,
  cartResponseSchema,
  createFoodRequestSchema,
  createOrderRequestSchema,
  DEFAULT_PRICING_POLICY,
  deleteFoodResponseSchema,
  deliveryAddressSchema,
  FOOD_CATEGORIES,
  foodDetailResponseSchema,
  foodListQuerySchema,
  foodListResponseSchema,
  formatINR,
  formatOrderStatusReason,
  healthResponseSchema,
  idempotencyKeySchema,
  internationalPhoneSchema,
  isSafeImageKey,
  loginRequestSchema,
  logoutResponseSchema,
  normalizeEmail,
  orderDetailResponseSchema,
  orderListQuerySchema,
  orderListResponseSchema,
  PAYMENT_MODE,
  postalCodeSchema,
  readinessResponseSchema,
  registerRequestSchema,
  resolveFoodImageUrl,
  SIMULATION_NOTICE,
  SIMULATION_PROVIDER,
  slugifyFoodName,
  updateCartItemRequestSchema,
  updateFoodAvailabilityRequestSchema,
  updateFoodRequestSchema,
  uploadedFoodImageResponseSchema,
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

  it('formats INR paise integers consistently and rejects non-integers', () => {
    expect(formatINR(0)).toBe('₹0.00');
    expect(formatINR(21900)).toBe('₹219.00');
    expect(formatINR(19950)).toBe('₹199.50');
    expect(formatINR(12345678)).toBe('₹1,23,456.78');
    expect(() => formatINR(19.99)).toThrow(RangeError);
    expect(() => formatINR(Number.NaN)).toThrow(RangeError);
  });

  it('validates safe image keys, food image URLs, and slugification', () => {
    expect(isSafeImageKey('food-550e8400-e29b-41d4-a716-446655440000.webp')).toBe(true);
    expect(isSafeImageKey('salad-greek-garden')).toBe(true);
    expect(isSafeImageKey('../etc/passwd')).toBe(false);
    expect(isSafeImageKey('dir/file.webp')).toBe(false);
    expect(isSafeImageKey('foo..bar.webp')).toBe(false);

    expect(resolveFoodImageUrl('food-abc.webp', 'http://localhost:4001/api/v1/')).toBe(
      'http://localhost:4001/api/v1/uploads/foods/food-abc.webp',
    );
    expect(resolveFoodImageUrl('../secret.png', 'http://localhost:4001/api/v1')).toBe('');

    expect(slugifyFoodName('  Peri Peri Paneer Roll!  ')).toBe('peri-peri-paneer-roll');
    expect(slugifyFoodName('Crème Brûlée Tart')).toBe('creme-brulee-tart');
  });

  it('validates admin food create, update, availability, query, upload, and dashboard schemas', () => {
    const createOk = createFoodRequestSchema.safeParse({
      name: 'Smoked Paneer Wrap',
      description: 'Charred cottage cheese with mint chutney in flaky wrap.',
      pricePaise: 24900,
      category: 'Rolls',
      imageKey: 'food-123.webp',
    });
    expect(createOk.success).toBe(true);
    if (createOk.success) {
      expect(createOk.data.isAvailable).toBe(true);
    }

    expect(
      createFoodRequestSchema.safeParse({
        name: 'Bad Price',
        description: 'Should reject fractional paise.',
        pricePaise: 249.5,
        category: 'Rolls',
        imageKey: 'food-123.webp',
      }).success,
    ).toBe(false);

    expect(
      createFoodRequestSchema.safeParse({
        name: 'Bad Category',
        description: 'Should reject unknown category.',
        pricePaise: 24900,
        category: 'Pizza',
        imageKey: 'food-123.webp',
      }).success,
    ).toBe(false);

    expect(updateFoodRequestSchema.safeParse({}).success).toBe(false);
    expect(updateFoodRequestSchema.safeParse({ pricePaise: 25900 }).success).toBe(true);
    expect(updateFoodAvailabilityRequestSchema.safeParse({ isAvailable: false }).success).toBe(
      true,
    );

    const adminQuery = adminFoodListQuerySchema.parse({});
    expect(adminQuery.active).toBe('all');

    expect(
      uploadedFoodImageResponseSchema.safeParse({
        success: true,
        data: {
          imageKey: 'food-123.webp',
          imageUrl: '/api/v1/uploads/foods/food-123.webp',
          mimeType: 'image/webp',
          sizeBytes: 4096,
          width: 640,
          height: 480,
        },
        meta: { requestId: 'req_up_1' },
      }).success,
    ).toBe(true);

    expect(
      deleteFoodResponseSchema.safeParse({
        success: true,
        data: {
          action: 'archived',
          food: {
            id: '65f0c1a9c4b0e1234567890a',
            name: 'Smoked Paneer Wrap',
            slug: 'smoked-paneer-wrap',
            description: 'Charred cottage cheese with mint chutney in flaky wrap.',
            pricePaise: 24900,
            category: 'Rolls',
            imageKey: 'food-123.webp',
            isAvailable: false,
            isActive: false,
            createdAt: '2026-12-23T00:00:00.000Z',
            updatedAt: '2026-12-23T00:00:00.000Z',
          },
        },
        meta: { requestId: 'req_del_1' },
      }).success,
    ).toBe(true);

    expect(
      adminDashboardSummaryResponseSchema.safeParse({
        success: true,
        data: {
          totalFoods: 32,
          availableFoods: 30,
          unavailableFoods: 2,
          archivedFoods: 1,
          categoryCount: 8,
          totalOrders: 0,
          pendingOrders: 0,
          totalSimulatedRevenuePaise: 0,
          totalCustomers: 3,
          paymentMode: 'SIMULATION_ONLY',
        },
        meta: { requestId: 'req_dash_1' },
      }).success,
    ).toBe(true);
  });

  it('validates cart item mutations and rejects client-supplied pricing fields', () => {
    const validAdd = addCartItemRequestSchema.safeParse({
      foodId: '65f0c1a9c4b0e1234567890a',
    });
    expect(validAdd.success).toBe(true);
    if (validAdd.success) {
      expect(validAdd.data.quantity).toBe(1);
    }

    expect(
      addCartItemRequestSchema.safeParse({
        foodId: 'not-an-object-id',
        quantity: 1,
      }).success,
    ).toBe(false);

    expect(
      addCartItemRequestSchema.safeParse({
        foodId: '65f0c1a9c4b0e1234567890a',
        quantity: 0,
      }).success,
    ).toBe(false);

    expect(
      addCartItemRequestSchema.safeParse({
        foodId: '65f0c1a9c4b0e1234567890a',
        quantity: CART_MAX_ITEM_QUANTITY + 1,
      }).success,
    ).toBe(false);

    // Rejects client-supplied price/total fields via .strict()
    expect(
      addCartItemRequestSchema.safeParse({
        foodId: '65f0c1a9c4b0e1234567890a',
        quantity: 2,
        pricePaise: 100,
      }).success,
    ).toBe(false);

    expect(updateCartItemRequestSchema.safeParse({ quantity: 3 }).success).toBe(true);
    expect(updateCartItemRequestSchema.safeParse({ quantity: 1.5 }).success).toBe(false);

    expect(
      cartResponseSchema.safeParse({
        success: true,
        data: {
          items: [
            {
              foodId: '65f0c1a9c4b0e1234567890a',
              name: 'Greek Garden Salad',
              slug: 'greek-garden-salad',
              category: 'Salad',
              imageKey: 'salad-greek-garden',
              unitPricePaise: 21900,
              quantity: 2,
              lineTotalPaise: 43800,
              isAvailable: true,
            },
          ],
          itemCount: 2,
          distinctItemCount: 1,
          hasUnavailableItems: false,
          notices: [],
          pricing: {
            subtotalPaise: 43800,
            deliveryFeePaise: DEFAULT_PRICING_POLICY.deliveryFeePaise,
            taxPaise: 2190,
            discountPaise: 0,
            totalPaise: 49990,
            currency: 'INR',
          },
          pricingPolicy: DEFAULT_PRICING_POLICY,
          updatedAt: '2026-12-24T00:00:00.000Z',
        },
        meta: { requestId: 'req_cart_1' },
      }).success,
    ).toBe(true);
  });

  it('validates delivery address, international phone numbers, idempotency key, and order DTOs', () => {
    expect(internationalPhoneSchema.safeParse('+91 98765 43210').success).toBe(true);
    expect(internationalPhoneSchema.safeParse('+1 (415) 555-2671').success).toBe(true);
    expect(internationalPhoneSchema.safeParse('0000000000').success).toBe(false);
    expect(internationalPhoneSchema.safeParse('12345').success).toBe(false);
    expect(internationalPhoneSchema.safeParse('+0987654321').success).toBe(false);
    expect(internationalPhoneSchema.safeParse('98765abcde').success).toBe(false);

    expect(postalCodeSchema.safeParse('560001').success).toBe(true);
    expect(postalCodeSchema.safeParse('SW1A 1AA').success).toBe(true);
    expect(postalCodeSchema.safeParse('---').success).toBe(false);

    const parsedAddress = deliveryAddressSchema.safeParse({
      recipientName: '  Aarav Sharma ',
      email: '  AARAV@Example.COM ',
      phone: '+91 98765   43210',
      addressLine1: '42 MG Road, Indiranagar',
      addressLine2: '   ',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560038',
      instructions: '',
    });
    expect(parsedAddress.success).toBe(true);
    if (parsedAddress.success) {
      expect(parsedAddress.data.email).toBe('aarav@example.com');
      expect(parsedAddress.data.phone).toBe('+91 98765 43210');
      expect(parsedAddress.data.addressLine2).toBeUndefined();
      expect(parsedAddress.data.instructions).toBeUndefined();
    }

    // Rejects client-supplied pricing or status fields on order creation
    expect(
      createOrderRequestSchema.safeParse({
        deliveryAddress: {
          recipientName: 'Aarav Sharma',
          email: 'aarav@example.com',
          phone: '+91 98765 43210',
          addressLine1: '42 MG Road, Indiranagar',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560038',
        },
        totalPaise: 100,
      }).success,
    ).toBe(false);

    expect(idempotencyKeySchema.safeParse('order-key-12345678').success).toBe(true);
    expect(idempotencyKeySchema.safeParse('short').success).toBe(false);
    expect(idempotencyKeySchema.safeParse('bad key with spaces').success).toBe(false);

    const orderQuery = orderListQuerySchema.parse({});
    expect(orderQuery.page).toBe(1);
    expect(orderQuery.pageSize).toBe(10);

    const adminQuery = adminOrderListQuerySchema.parse({
      status: 'PENDING_PAYMENT',
      dateFrom: '2026-12-20',
    });
    expect(adminQuery.pageSize).toBe(20);
    expect(adminQuery.status).toBe('PENDING_PAYMENT');

    const orderDto = {
      id: '65f0c1a9c4b0e1234567890b',
      orderNumber: 'SB-20261224-A1B2C3',
      userId: '65f0c1a9c4b0e12345678901',
      items: [
        {
          foodId: '65f0c1a9c4b0e1234567890a',
          name: 'Greek Garden Salad',
          imageKey: 'salad-greek-garden',
          unitPricePaise: 21900,
          quantity: 2,
          lineTotalPaise: 43800,
        },
      ],
      deliveryAddress: {
        recipientName: 'Aarav Sharma',
        email: 'aarav@example.com',
        phone: '+91 98765 43210',
        addressLine1: '42 MG Road, Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560038',
      },
      pricing: {
        subtotalPaise: 43800,
        deliveryFeePaise: 4000,
        taxPaise: 2190,
        discountPaise: 0,
        totalPaise: 49990,
        currency: 'INR' as const,
      },
      currency: 'INR' as const,
      orderStatus: 'PENDING_PAYMENT' as const,
      paymentStatus: 'NOT_STARTED' as const,
      isPaymentSimulated: true as const,
      paymentNotice: SIMULATION_NOTICE,
      statusHistory: [
        {
          toStatus: 'PENDING_PAYMENT' as const,
          actorRole: 'customer' as const,
          actorId: '65f0c1a9c4b0e12345678901',
          reason: 'Order created awaiting simulated payment',
          changedAt: '2026-12-24T10:00:00.000Z',
        },
      ],
      createdAt: '2026-12-24T10:00:00.000Z',
      updatedAt: '2026-12-24T10:00:00.000Z',
    };

    expect(
      orderDetailResponseSchema.safeParse({
        success: true,
        data: orderDto,
        meta: { requestId: 'req_ord_1' },
      }).success,
    ).toBe(true);

    expect(
      orderListResponseSchema.safeParse({
        success: true,
        data: {
          items: [orderDto],
          pagination: {
            page: 1,
            pageSize: 10,
            totalItems: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        },
        meta: { requestId: 'req_ord_2' },
      }).success,
    ).toBe(true);
  });

  it('rejects impossible calendar dates and inverted date ranges in adminOrderListQuerySchema', () => {
    expect(
      adminOrderListQuerySchema.safeParse({ dateFrom: '2026-02-28', dateTo: '2026-12-31' }).success,
    ).toBe(true);
    expect(
      adminOrderListQuerySchema.safeParse({ dateFrom: '2026-12-20', dateTo: '2026-12-20' }).success,
    ).toBe(true);
    expect(
      adminOrderListQuerySchema.safeParse({ dateFrom: '2026-12-25', dateTo: '2026-12-20' }).success,
    ).toBe(false);
    expect(adminOrderListQuerySchema.safeParse({ dateFrom: '2026-02-30' }).success).toBe(false);
    expect(adminOrderListQuerySchema.safeParse({ dateTo: '2026-99-99' }).success).toBe(false);
  });

  it('normalizes legacy system timeline reasons without mutating custom admin notes', () => {
    expect(formatOrderStatusReason('Order created awaiting simulated payment')).toBe(
      'Order created awaiting payment',
    );
    expect(
      formatOrderStatusReason(
        'Simulated payment succeeded (SIM-20261225-07EF729DA2) — no real money moved',
      ),
    ).toBe('Payment succeeded (SIM-20261225-07EF729DA2)');
    expect(formatOrderStatusReason('Admin updated order status from READY to DELIVERED')).toBe(
      'Admin updated order status from READY to DELIVERED',
    );
    expect(formatOrderStatusReason('Customer requested demo tasting', 'admin')).toBe(
      'Customer requested demo tasting',
    );
    expect(formatOrderStatusReason('Simulated refund issued manually', 'admin')).toBe(
      'Simulated refund issued manually',
    );
  });
});

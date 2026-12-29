import { z } from 'zod';

export const API_PREFIX = '/api/v1' as const;

export const PAYMENT_MODE = 'SIMULATION_ONLY' as const;

export const SIMULATION_PROVIDER = 'SAPPBITE_INTERNAL_SIMULATOR' as const;

export const SIMULATION_NOTICE =
  'SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED AND NO MONEY IS MOVED.' as const;

export const FOOD_CATEGORIES = [
  'Salad',
  'Rolls',
  'Dessert',
  'Pasta',
  'Noodles',
  'Sandwich',
  'Cake',
  'Pure Veg',
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const foodCategorySchema = z.enum(FOOD_CATEGORIES);

export const USER_ROLES = ['customer', 'admin'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const userRoleSchema = z.enum(USER_ROLES);

export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const orderStatusSchema = z.enum(ORDER_STATUSES);

export const PAYMENT_STATUSES = [
  'NOT_STARTED',
  'SIMULATED_PENDING',
  'SIMULATED_PROCESSING',
  'SIMULATED_SUCCEEDED',
  'SIMULATED_FAILED',
  'SIMULATED_CANCELLED',
  'SIMULATED_TIMEOUT',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);

export const PAYMENT_METHODS = ['SIMULATED_CARD', 'SIMULATED_UPI', 'SIMULATED_WALLET'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);

export const PAYMENT_SCENARIOS = ['APPROVE', 'DECLINE', 'CANCEL', 'PROCESSING', 'TIMEOUT'] as const;
export type PaymentScenario = (typeof PAYMENT_SCENARIOS)[number];
export const paymentScenarioSchema = z.enum(PAYMENT_SCENARIOS);

export const apiMetaSchema = z.object({
  requestId: z.string().min(1),
});

export type ApiMeta = z.infer<typeof apiMetaSchema>;

export function apiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z.object({
    success: z.literal(true),
    data: dataSchema,
    meta: apiMetaSchema,
  });
}

export interface ApiSuccessResponse<TData> {
  success: true;
  data: TData;
  meta: ApiMeta;
}

export const apiErrorDetailSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  fields: z.record(z.string(), z.array(z.string())).optional(),
});

export type ApiErrorDetail = z.infer<typeof apiErrorDetailSchema>;

export const apiErrorResponseSchema = z.object({
  success: z.literal(false),
  error: apiErrorDetailSchema,
  meta: apiMetaSchema,
});

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;

export const healthStatusSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('sappbite-api'),
  version: z.string().min(1),
  timestamp: z.iso.datetime(),
  uptimeSeconds: z.number().nonnegative(),
  environment: z.enum(['development', 'test', 'production']),
  paymentMode: z.literal(PAYMENT_MODE),
});

export type HealthStatus = z.infer<typeof healthStatusSchema>;

export const healthResponseSchema = apiSuccessSchema(healthStatusSchema);

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const databaseReadinessSchema = z.enum([
  'disconnected',
  'connected',
  'connecting',
  'disconnecting',
]);

export type DatabaseReadiness = z.infer<typeof databaseReadinessSchema>;

export const readinessStatusSchema = z.object({
  status: z.literal('ready'),
  service: z.literal('sappbite-api'),
  version: z.string().min(1),
  timestamp: z.iso.datetime(),
  uptimeSeconds: z.number().nonnegative(),
  environment: z.enum(['development', 'test', 'production']),
  paymentMode: z.literal(PAYMENT_MODE),
  checks: z.object({
    database: databaseReadinessSchema,
  }),
});

export type ReadinessStatus = z.infer<typeof readinessStatusSchema>;

export const readinessResponseSchema = apiSuccessSchema(readinessStatusSchema);

export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;

export const foodDtoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slug: z.string().min(1),
  description: z.string().min(1),
  pricePaise: z.number().int().positive(),
  category: foodCategorySchema,
  imageKey: z.string().min(1),
  isAvailable: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type FoodDto = z.infer<typeof foodDtoSchema>;

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(50),
  totalItems: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
  hasNextPage: z.boolean(),
  hasPreviousPage: z.boolean(),
});

export type PaginationMeta = z.infer<typeof paginationMetaSchema>;

export const foodListQuerySchema = z.object({
  category: foodCategorySchema.optional(),
  search: z.string().trim().min(1).max(100).optional(),
  available: z.enum(['true', 'false']).optional(),
  page: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,4}$/, 'page must be a positive integer')
    .transform((value) => Number.parseInt(value, 10))
    .default(1),
  pageSize: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,1}$/, 'pageSize must be between 1 and 50')
    .transform((value) => Number.parseInt(value, 10))
    .refine((value) => value >= 1 && value <= 50, 'pageSize must be between 1 and 50')
    .default(12),
});

export type FoodListQuery = z.infer<typeof foodListQuerySchema>;

export const foodListDataSchema = z.object({
  items: z.array(foodDtoSchema),
  pagination: paginationMetaSchema,
});

export type FoodListData = z.infer<typeof foodListDataSchema>;

export const foodListResponseSchema = apiSuccessSchema(foodListDataSchema);
export const foodDetailResponseSchema = apiSuccessSchema(foodDtoSchema);

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const normalizedEmailSchema = z
  .string()
  .trim()
  .max(254, 'Email must be at most 254 characters.')
  .pipe(z.email({ message: 'Please provide a valid email address.' }))
  .transform((value) => value.toLowerCase());

export const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .refine((value) => /[a-z]/.test(value), 'Password must include at least one lowercase letter.')
  .refine((value) => /[A-Z]/.test(value), 'Password must include at least one uppercase letter.')
  .refine((value) => /\d/.test(value), 'Password must include at least one number.');

export const loginPasswordSchema = z
  .string()
  .min(1, 'Password is required.')
  .max(128, 'Password must be at most 128 characters.');

export const registerRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(100, 'Name must be at most 100 characters.'),
    email: normalizedEmailSchema,
    password: passwordPolicySchema,
    phone: z
      .string()
      .trim()
      .min(7, 'Phone number must be at least 7 characters.')
      .max(24, 'Phone number must be at most 24 characters.')
      .optional(),
  })
  .strict();

export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const adminRegisterRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(100, 'Name must be at most 100 characters.'),
    email: normalizedEmailSchema,
    password: passwordPolicySchema,
  })
  .strict();

export type AdminRegisterRequest = z.infer<typeof adminRegisterRequestSchema>;

export const loginRequestSchema = z
  .object({
    email: normalizedEmailSchema,
    password: loginPasswordSchema,
  })
  .strict();

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const userDtoSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.email(),
  role: userRoleSchema,
  phone: z.string().optional(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type UserDto = z.infer<typeof userDtoSchema>;

export const authSessionDataSchema = z.object({
  user: userDtoSchema,
  accessToken: z.string().min(1),
  expiresInSeconds: z.number().int().positive(),
});

export type AuthSessionData = z.infer<typeof authSessionDataSchema>;

export const authMeDataSchema = z.object({
  user: userDtoSchema,
});

export type AuthMeData = z.infer<typeof authMeDataSchema>;

export const logoutDataSchema = z.object({
  loggedOut: z.literal(true),
});

export type LogoutData = z.infer<typeof logoutDataSchema>;

export const authSessionResponseSchema = apiSuccessSchema(authSessionDataSchema);
export const authMeResponseSchema = apiSuccessSchema(authMeDataSchema);
export const logoutResponseSchema = apiSuccessSchema(logoutDataSchema);

export const ALLOWED_FOOD_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedFoodImageMimeType = (typeof ALLOWED_FOOD_IMAGE_MIME_TYPES)[number];

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SAFE_IMAGE_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$/;

export function isSafeImageKey(value: string): boolean {
  return SAFE_IMAGE_KEY_PATTERN.test(value) && !value.includes('..');
}

export function slugifyFoodName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

export const foodImageKeySchema = z
  .string()
  .trim()
  .min(1, 'Image key is required.')
  .max(255, 'Image key must be at most 255 characters.')
  .refine(isSafeImageKey, 'Image key contains invalid characters.');

export const foodSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Slug must be at least 2 characters.')
  .max(140, 'Slug must be at most 140 characters.')
  .regex(SLUG_PATTERN, 'Slug may only contain lowercase letters, numbers, and single hyphens.');

export const createFoodRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(120, 'Name must be at most 120 characters.'),
    slug: foodSlugSchema.optional(),
    description: z
      .string()
      .trim()
      .min(5, 'Description must be at least 5 characters.')
      .max(600, 'Description must be at most 600 characters.'),
    pricePaise: z
      .number()
      .int('Price must be an integer number of paise.')
      .min(100, 'Price must be at least 100 paise (₹1.00).')
      .max(10_000_000, 'Price must be at most 10,000,000 paise (₹1,00,000.00).'),
    category: foodCategorySchema,
    imageKey: foodImageKeySchema,
    isAvailable: z.boolean().default(true),
  })
  .strict();

export type CreateFoodRequest = z.infer<typeof createFoodRequestSchema>;

export const updateFoodRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(120, 'Name must be at most 120 characters.')
      .optional(),
    slug: foodSlugSchema.optional(),
    description: z
      .string()
      .trim()
      .min(5, 'Description must be at least 5 characters.')
      .max(600, 'Description must be at most 600 characters.')
      .optional(),
    pricePaise: z
      .number()
      .int('Price must be an integer number of paise.')
      .min(100, 'Price must be at least 100 paise (₹1.00).')
      .max(10_000_000, 'Price must be at most 10,000,000 paise (₹1,00,000.00).')
      .optional(),
    category: foodCategorySchema.optional(),
    imageKey: foodImageKeySchema.optional(),
    isAvailable: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a food item.',
  });

export type UpdateFoodRequest = z.infer<typeof updateFoodRequestSchema>;

export const updateFoodAvailabilityRequestSchema = z
  .object({
    isAvailable: z.boolean(),
  })
  .strict();

export type UpdateFoodAvailabilityRequest = z.infer<typeof updateFoodAvailabilityRequestSchema>;

export const adminFoodListQuerySchema = foodListQuerySchema.extend({
  active: z.enum(['all', 'true', 'false']).default('all'),
});

export type AdminFoodListQuery = z.infer<typeof adminFoodListQuerySchema>;

export const deleteFoodDataSchema = z.object({
  action: z.enum(['archived', 'deleted']),
  food: foodDtoSchema,
});

export type DeleteFoodData = z.infer<typeof deleteFoodDataSchema>;
export const deleteFoodResponseSchema = apiSuccessSchema(deleteFoodDataSchema);

export const uploadedFoodImageDataSchema = z.object({
  imageKey: foodImageKeySchema,
  imageUrl: z.string().min(1),
  mimeType: z.literal('image/webp'),
  sizeBytes: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export type UploadedFoodImageData = z.infer<typeof uploadedFoodImageDataSchema>;
export const uploadedFoodImageResponseSchema = apiSuccessSchema(uploadedFoodImageDataSchema);

export const adminDashboardSummarySchema = z.object({
  totalFoods: z.number().int().nonnegative(),
  availableFoods: z.number().int().nonnegative(),
  unavailableFoods: z.number().int().nonnegative(),
  archivedFoods: z.number().int().nonnegative(),
  categoryCount: z.number().int().nonnegative(),
  totalOrders: z.number().int().nonnegative(),
  pendingOrders: z.number().int().nonnegative(),
  totalSimulatedRevenuePaise: z.number().int().nonnegative(),
  totalCustomers: z.number().int().nonnegative(),
  paymentMode: z.literal(PAYMENT_MODE),
});

export type AdminDashboardSummary = z.infer<typeof adminDashboardSummarySchema>;
export const adminDashboardSummaryResponseSchema = apiSuccessSchema(adminDashboardSummarySchema);

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(pricePaise: number): string {
  if (!Number.isSafeInteger(pricePaise)) {
    throw new RangeError('pricePaise must be a safe integer.');
  }
  return inrFormatter.format(pricePaise / 100);
}

const IMAGE_EXTENSION_PATTERN = /\.[a-z0-9]{2,5}$/i;

export const SEEDED_FOOD_IMAGE_KEYS = [
  'salad-greek-garden',
  'salad-veg-caesar',
  'salad-clover-quinoa',
  'salad-chicken-protein',
  'rolls-lasagna-herb',
  'rolls-peri-peri-paneer',
  'rolls-chicken-kathi',
  'rolls-veg-spring',
  'dessert-ripple-berry-gelato',
  'dessert-chocolate-sundae',
  'dessert-panna-cotta-jar',
  'dessert-mango-sorbet',
  'sandwich-chicken-club',
  'sandwich-pesto-panini',
  'sandwich-mumbai-toastie',
  'sandwich-avocado-brioche',
  'cake-classic-tiramisu',
  'cake-red-velvet',
  'cake-butterscotch',
  'cake-blueberry-cheesecake',
  'pureveg-garlic-mushroom',
  'pureveg-paneer-tikka-bowl',
  'pureveg-zucchini-medley',
  'pureveg-dal-khichdi',
  'pasta-creamy-cheese',
  'pasta-arrabbiata-rigatoni',
  'pasta-truffle-fettuccine',
  'pasta-basil-pesto',
  'noodles-butter-garlic',
  'noodles-schezwan-veg',
  'noodles-chicken-ramen',
  'noodles-thai-basil',
] as const;

const SEEDED_IMAGE_KEY_SET = new Set<string>(SEEDED_FOOD_IMAGE_KEYS);

export function isSeededFoodImageKey(imageKey: string): boolean {
  return SEEDED_IMAGE_KEY_SET.has(imageKey);
}

export function resolveFoodImageUrl(imageKey: string, apiBaseUrl: string): string {
  const normalizedBase = apiBaseUrl.replace(/\/+$/, '');
  if (!isSafeImageKey(imageKey)) {
    return '';
  }
  return `${normalizedBase}/uploads/foods/${encodeURIComponent(imageKey)}`;
}

export function resolveCatalogFoodImageSrc(imageKey: string, apiBaseUrl: string): string {
  if (!isSafeImageKey(imageKey)) {
    return '';
  }
  if (IMAGE_EXTENSION_PATTERN.test(imageKey)) {
    return resolveFoodImageUrl(imageKey, apiBaseUrl);
  }
  if (isSeededFoodImageKey(imageKey)) {
    return `/assets/foods/${imageKey}.webp`;
  }
  return resolveFoodImageUrl(imageKey, apiBaseUrl);
}

export const CART_MAX_DISTINCT_ITEMS = 50 as const;
export const CART_MAX_ITEM_QUANTITY = 50 as const;

export const DEFAULT_PRICING_POLICY = {
  currency: 'INR',
  deliveryFeePaise: 4000,
  taxRateBps: 500,
} as const;

export const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;

export const objectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_PATTERN, 'Invalid resource ID format.');

export const cartQuantitySchema = z
  .number()
  .int('Quantity must be a whole number.')
  .min(1, 'Quantity must be at least 1.')
  .max(CART_MAX_ITEM_QUANTITY, `Quantity cannot exceed ${CART_MAX_ITEM_QUANTITY}.`);

export const addCartItemRequestSchema = z
  .object({
    foodId: objectIdSchema,
    quantity: cartQuantitySchema.default(1),
  })
  .strict();

export type AddCartItemRequest = z.infer<typeof addCartItemRequestSchema>;

export const updateCartItemRequestSchema = z
  .object({
    quantity: cartQuantitySchema,
  })
  .strict();

export type UpdateCartItemRequest = z.infer<typeof updateCartItemRequestSchema>;

export const cartItemDtoSchema = z.object({
  foodId: z.string().min(1),
  name: z.string().min(1),
  slug: z.string().min(1),
  category: foodCategorySchema,
  imageKey: z.string().min(1),
  unitPricePaise: z.number().int().positive(),
  quantity: cartQuantitySchema,
  lineTotalPaise: z.number().int().nonnegative(),
  isAvailable: z.boolean(),
});

export type CartItemDto = z.infer<typeof cartItemDtoSchema>;

export const cartPricingSchema = z.object({
  subtotalPaise: z.number().int().nonnegative(),
  deliveryFeePaise: z.number().int().nonnegative(),
  taxPaise: z.number().int().nonnegative(),
  discountPaise: z.number().int().nonnegative(),
  totalPaise: z.number().int().nonnegative(),
  currency: z.literal('INR'),
});

export type CartPricing = z.infer<typeof cartPricingSchema>;

export const cartPricingPolicySchema = z.object({
  currency: z.literal('INR'),
  deliveryFeePaise: z.number().int().nonnegative(),
  taxRateBps: z.number().int().nonnegative(),
});

export type CartPricingPolicy = z.infer<typeof cartPricingPolicySchema>;

export const cartNoticeSchema = z.object({
  code: z.enum(['FOOD_REMOVED', 'FOOD_UNAVAILABLE']),
  foodId: z.string().min(1),
  message: z.string().min(1),
});

export type CartNotice = z.infer<typeof cartNoticeSchema>;

export const cartDtoSchema = z.object({
  items: z.array(cartItemDtoSchema),
  itemCount: z.number().int().nonnegative(),
  distinctItemCount: z.number().int().nonnegative(),
  hasUnavailableItems: z.boolean(),
  notices: z.array(cartNoticeSchema),
  pricing: cartPricingSchema,
  pricingPolicy: cartPricingPolicySchema,
  updatedAt: z.iso.datetime().nullable(),
});

export type CartDto = z.infer<typeof cartDtoSchema>;
export const cartResponseSchema = apiSuccessSchema(cartDtoSchema);

export const ORDER_MAX_DISTINCT_ITEMS = CART_MAX_DISTINCT_ITEMS;
export const ORDER_MAX_ITEM_QUANTITY = CART_MAX_ITEM_QUANTITY;

export const internationalPhoneSchema = z
  .string()
  .trim()
  .min(7, 'Phone number must be at least 7 characters.')
  .max(24, 'Phone number must be at most 24 characters.')
  .regex(
    /^\+?[\d\s().-]+$/,
    'Phone number may only contain digits, spaces, parentheses, hyphens, and an optional leading +.',
  )
  .refine((value) => {
    const digits = value.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      return false;
    }
    if (value.startsWith('+') && digits.startsWith('0')) {
      return false;
    }
    if (/^(\d)\1+$/.test(digits)) {
      return false;
    }
    return true;
  }, 'Please enter a valid international phone number (7 to 15 digits).')
  .transform((value) => value.replace(/\s+/g, ' '));

export const postalCodeSchema = z
  .string()
  .trim()
  .min(3, 'Postal code must be at least 3 characters.')
  .max(20, 'Postal code must be at most 20 characters.')
  .regex(/^[A-Za-z0-9][A-Za-z0-9\s-]*[A-Za-z0-9]$/, 'Please enter a valid postal code.')
  .refine(
    (value) => value.replace(/[^A-Za-z0-9]/g, '').length >= 3,
    'Postal code must contain at least 3 letters or numbers.',
  )
  .transform((value) => value.replace(/\s+/g, ' '));

export const deliveryAddressSchema = z
  .object({
    recipientName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(100, 'Full name must be at most 100 characters.'),
    email: normalizedEmailSchema,
    phone: internationalPhoneSchema,
    addressLine1: z
      .string()
      .trim()
      .min(5, 'Address line 1 must be at least 5 characters.')
      .max(200, 'Address line 1 must be at most 200 characters.'),
    addressLine2: z
      .string()
      .trim()
      .max(200, 'Address line 2 must be at most 200 characters.')
      .optional()
      .transform((value) => (value === undefined || value === '' ? undefined : value)),
    city: z
      .string()
      .trim()
      .min(2, 'City must be at least 2 characters.')
      .max(100, 'City must be at most 100 characters.'),
    state: z
      .string()
      .trim()
      .min(2, 'State must be at least 2 characters.')
      .max(100, 'State must be at most 100 characters.'),
    postalCode: postalCodeSchema,
    instructions: z
      .string()
      .trim()
      .max(300, 'Delivery instructions must be at most 300 characters.')
      .optional()
      .transform((value) => (value === undefined || value === '' ? undefined : value)),
  })
  .strict();

export type DeliveryAddressInput = z.input<typeof deliveryAddressSchema>;
export type DeliveryAddress = z.output<typeof deliveryAddressSchema>;

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'Idempotency-Key must be at least 8 characters.')
  .max(128, 'Idempotency-Key must be at most 128 characters.')
  .regex(/^[a-zA-Z0-9._:-]+$/, 'Idempotency-Key contains invalid characters.');

export const createOrderRequestSchema = z
  .object({
    deliveryAddress: deliveryAddressSchema,
  })
  .strict();

export type CreateOrderRequest = z.infer<typeof createOrderRequestSchema>;

export const orderItemSnapshotDtoSchema = z.object({
  foodId: z.string().min(1),
  name: z.string().min(1),
  imageKey: z.string().min(1),
  unitPricePaise: z.number().int().positive(),
  quantity: cartQuantitySchema,
  lineTotalPaise: z.number().int().positive(),
});

export type OrderItemSnapshotDto = z.infer<typeof orderItemSnapshotDtoSchema>;

export const deliveryAddressSnapshotDtoSchema = z.object({
  recipientName: z.string().min(1),
  email: z.email(),
  phone: z.string().min(1),
  addressLine1: z.string().min(1),
  addressLine2: z.string().optional(),
  city: z.string().min(1),
  state: z.string().min(1),
  postalCode: z.string().min(1),
  instructions: z.string().optional(),
});

export type DeliveryAddressSnapshotDto = z.infer<typeof deliveryAddressSnapshotDtoSchema>;

export const orderPricingSnapshotDtoSchema = cartPricingSchema;
export type OrderPricingSnapshotDto = z.infer<typeof orderPricingSnapshotDtoSchema>;

export const orderStatusHistoryEntryDtoSchema = z.object({
  fromStatus: orderStatusSchema.optional(),
  toStatus: orderStatusSchema,
  actorRole: z.enum(['customer', 'admin', 'system']),
  actorId: z.string().min(1).optional(),
  reason: z.string().optional(),
  changedAt: z.iso.datetime(),
});

export type OrderStatusHistoryEntryDto = z.infer<typeof orderStatusHistoryEntryDtoSchema>;

export const orderDtoSchema = z.object({
  id: z.string().min(1),
  orderNumber: z.string().min(1),
  userId: z.string().min(1),
  items: z.array(orderItemSnapshotDtoSchema).min(1),
  deliveryAddress: deliveryAddressSnapshotDtoSchema,
  pricing: orderPricingSnapshotDtoSchema,
  currency: z.literal('INR'),
  orderStatus: orderStatusSchema,
  paymentStatus: paymentStatusSchema,
  latestPaymentAttemptId: z.string().min(1).optional(),
  isPaymentSimulated: z.literal(true),
  paymentNotice: z.literal(SIMULATION_NOTICE),
  statusHistory: z.array(orderStatusHistoryEntryDtoSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type OrderDto = z.infer<typeof orderDtoSchema>;

export const orderListQuerySchema = z.object({
  status: orderStatusSchema.optional(),
  page: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,4}$/, 'page must be a positive integer')
    .transform((value) => Number.parseInt(value, 10))
    .default(1),
  pageSize: z
    .string()
    .trim()
    .regex(/^[1-9]\d{0,1}$/, 'pageSize must be between 1 and 50')
    .transform((value) => Number.parseInt(value, 10))
    .refine((value) => value >= 1 && value <= 50, 'pageSize must be between 1 and 50')
    .default(10),
});

export type OrderListQuery = z.infer<typeof orderListQuerySchema>;

function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    !Number.isNaN(date.getTime()) &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const dateFilterSchema = z
  .string()
  .trim()
  .refine(
    (value) => isValidCalendarDate(value) || z.iso.datetime().safeParse(value).success,
    'Date filter must be a valid YYYY-MM-DD date or an ISO-8601 UTC datetime.',
  );

export const adminOrderListQuerySchema = orderListQuerySchema
  .extend({
    paymentStatus: paymentStatusSchema.optional(),
    search: z.string().trim().min(1).max(100).optional(),
    dateFrom: dateFilterSchema.optional(),
    dateTo: dateFilterSchema.optional(),
    pageSize: z
      .string()
      .trim()
      .regex(/^[1-9]\d{0,1}$/, 'pageSize must be between 1 and 50')
      .transform((value) => Number.parseInt(value, 10))
      .refine((value) => value >= 1 && value <= 50, 'pageSize must be between 1 and 50')
      .default(20),
  })
  .refine(
    (data) => {
      if (!data.dateFrom || !data.dateTo) {
        return true;
      }
      const fromIso = isValidCalendarDate(data.dateFrom)
        ? `${data.dateFrom}T00:00:00.000Z`
        : data.dateFrom;
      const toIso = isValidCalendarDate(data.dateTo) ? `${data.dateTo}T23:59:59.999Z` : data.dateTo;
      return Date.parse(fromIso) <= Date.parse(toIso);
    },
    {
      message: 'dateFrom must be less than or equal to dateTo.',
      path: ['dateFrom'],
    },
  );

export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

export const orderListDataSchema = z.object({
  items: z.array(orderDtoSchema),
  pagination: paginationMetaSchema,
});

export type OrderListData = z.infer<typeof orderListDataSchema>;

export const orderListResponseSchema = apiSuccessSchema(orderListDataSchema);
export const orderDetailResponseSchema = apiSuccessSchema(orderDtoSchema);

export const SIMULATOR_VERSION = '1.0.0' as const;

export const PAYMENT_RESOLVE_OUTCOMES = ['APPROVE', 'DECLINE', 'CANCEL', 'TIMEOUT'] as const;
export type PaymentResolveOutcome = (typeof PAYMENT_RESOLVE_OUTCOMES)[number];
export const paymentResolveOutcomeSchema = z.enum(PAYMENT_RESOLVE_OUTCOMES);

export const ADMIN_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_PAYMENT: ['CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export function getAllowedAdminOrderTransitions(
  orderStatus: OrderStatus,
  paymentStatus: PaymentStatus,
): readonly OrderStatus[] {
  const candidates = ADMIN_ORDER_TRANSITIONS[orderStatus];
  if (orderStatus === 'PENDING_PAYMENT') {
    return candidates;
  }
  if (paymentStatus !== 'SIMULATED_SUCCEEDED') {
    return [];
  }
  return candidates;
}

export const updateAdminOrderStatusRequestSchema = z
  .object({
    orderStatus: orderStatusSchema,
    reason: z
      .string()
      .trim()
      .min(1, 'Reason cannot be empty.')
      .max(240, 'Reason must be at most 240 characters.')
      .optional(),
  })
  .strict();

export type UpdateAdminOrderStatusRequest = z.infer<typeof updateAdminOrderStatusRequestSchema>;

export const createPaymentSimulationRequestSchema = z
  .object({
    orderId: objectIdSchema,
    method: paymentMethodSchema,
    scenario: paymentScenarioSchema.optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export type CreatePaymentSimulationRequest = z.infer<typeof createPaymentSimulationRequestSchema>;

export const resolvePaymentSimulationRequestSchema = z
  .object({
    outcome: paymentResolveOutcomeSchema,
    reason: z
      .string()
      .trim()
      .min(1, 'Reason cannot be empty.')
      .max(240, 'Reason must be at most 240 characters.')
      .optional(),
  })
  .strict();

export type ResolvePaymentSimulationRequest = z.infer<typeof resolvePaymentSimulationRequestSchema>;

export const paymentAttemptDtoSchema = z.object({
  id: z.string().min(1),
  attemptReference: z.string().min(1),
  orderId: z.string().min(1),
  userId: z.string().min(1),
  amountPaise: z.number().int().positive(),
  currency: z.literal('INR'),
  method: paymentMethodSchema,
  scenario: paymentScenarioSchema,
  status: paymentStatusSchema,
  provider: z.literal(SIMULATION_PROVIDER),
  isSimulated: z.literal(true),
  paymentNotice: z.literal(SIMULATION_NOTICE),
  simulatorVersion: z.string().min(1),
  resolvedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type PaymentAttemptDto = z.infer<typeof paymentAttemptDtoSchema>;

export const paymentSimulationEventDtoSchema = z.object({
  id: z.string().min(1),
  eventKey: z.string().min(1),
  attemptId: z.string().min(1),
  orderId: z.string().min(1),
  eventType: z.string().min(1),
  previousStatus: paymentStatusSchema,
  nextStatus: paymentStatusSchema,
  result: z.string().min(1),
  diagnosticMessage: z.string().min(1),
  occurredAt: z.iso.datetime(),
  isSimulated: z.literal(true),
});

export type PaymentSimulationEventDto = z.infer<typeof paymentSimulationEventDtoSchema>;

export const paymentSimulationResultDtoSchema = z.object({
  attempt: paymentAttemptDtoSchema,
  order: orderDtoSchema,
  events: z.array(paymentSimulationEventDtoSchema),
  isSimulated: z.literal(true),
  provider: z.literal(SIMULATION_PROVIDER),
  paymentNotice: z.literal(SIMULATION_NOTICE),
});

export type PaymentSimulationResultDto = z.infer<typeof paymentSimulationResultDtoSchema>;

export const orderPaymentHistoryDataSchema = z.object({
  orderId: z.string().min(1),
  orderNumber: z.string().min(1),
  orderStatus: orderStatusSchema,
  paymentStatus: paymentStatusSchema,
  isPaymentSimulated: z.literal(true),
  paymentNotice: z.literal(SIMULATION_NOTICE),
  attempts: z.array(paymentAttemptDtoSchema),
  events: z.array(paymentSimulationEventDtoSchema),
});

export type OrderPaymentHistoryData = z.infer<typeof orderPaymentHistoryDataSchema>;

export const paymentSimulationResponseSchema = apiSuccessSchema(paymentSimulationResultDtoSchema);
export const paymentAttemptResponseSchema = apiSuccessSchema(paymentAttemptDtoSchema);
export const orderPaymentHistoryResponseSchema = apiSuccessSchema(orderPaymentHistoryDataSchema);

/** Normalizes system-generated order status history reasons (including legacy persisted entries) without mutating admin notes. */
export function formatOrderStatusReason(
  reason: string,
  actorRole?: OrderStatusHistoryEntryDto['actorRole'],
): string {
  const trimmed = reason.trim();
  if (!trimmed) {
    return 'Status updated';
  }
  if (actorRole === 'admin') {
    return trimmed;
  }
  const isLegacySystemReason =
    actorRole === 'system' ||
    /^Order created awaiting simulated payment$/i.test(trimmed) ||
    /^Simulated payment\b/i.test(trimmed) ||
    /\s*[—–-]\s*no real money(?: was)? moved\.?$/i.test(trimmed);
  if (!isLegacySystemReason) {
    return trimmed;
  }
  const cleaned = trimmed
    .replace(/\s*[—–-]\s*no real money(?: was)? moved\.?/gi, '')
    .replace(/\b(?:simulated|synthetic|simulation|demo)\s+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!cleaned) {
    return 'Status updated';
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

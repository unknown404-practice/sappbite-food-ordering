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

import { z } from 'zod';

export const API_PREFIX = '/api/v1' as const;

export const PAYMENT_MODE = 'SIMULATION_ONLY' as const;

export const SIMULATION_NOTICE =
  'SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED AND NO MONEY IS MOVED.' as const;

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

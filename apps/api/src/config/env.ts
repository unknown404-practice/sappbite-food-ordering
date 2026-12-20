import { z } from 'zod';

const BASE_10_PORT_PATTERN = /^[1-9]\d{0,4}$/;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z
    .string()
    .trim()
    .min(1)
    .refine(
      (host) => !/\s/.test(host) && !host.includes('://'),
      'API_HOST must be a hostname or IP address without whitespace or a URL scheme.',
    )
    .default('127.0.0.1'),
  API_PORT: z
    .string()
    .trim()
    .regex(BASE_10_PORT_PATTERN, 'API_PORT must be a base-10 integer between 1 and 65535.')
    .transform((value) => Number.parseInt(value, 10))
    .refine((value) => value >= 1 && value <= 65535, 'API_PORT must be between 1 and 65535.')
    .default(4001),
});

export type RuntimeEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): RuntimeEnv {
  const result = envSchema.safeParse({
    NODE_ENV: source['NODE_ENV'],
    API_HOST: source['API_HOST'],
    API_PORT: source['API_PORT'],
  });

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${details}`);
  }

  return result.data;
}

import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAYMENT_SCENARIOS } from '@sappbite/contracts';
import dotenv from 'dotenv';
import { z } from 'zod';

const BASE_10_PORT_PATTERN = /^[1-9]\d{0,4}$/;
const DNS_HOSTNAME_PATTERN =
  /^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?))*$/;
const MONGODB_URI_PATTERN = /^mongodb(?:\+srv)?:\/\/\S+$/;

function isValidApiHost(host: string): boolean {
  if (isIP(host) !== 0) {
    return true;
  }
  if (!DNS_HOSTNAME_PATTERN.test(host)) {
    return false;
  }
  const lastLabel = host.split('.').pop() ?? '';
  return !/^\d+$/.test(lastLabel);
}

function isValidOrigin(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.origin === value &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

const booleanFlagSchema = z.enum(['true', 'false']).transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_HOST: z
      .string()
      .trim()
      .min(1)
      .refine(isValidApiHost, 'API_HOST must be a valid hostname or unbracketed IP address.')
      .default('127.0.0.1'),
    API_PORT: z
      .string()
      .trim()
      .regex(BASE_10_PORT_PATTERN, 'API_PORT must be a base-10 integer between 1 and 65535.')
      .transform((value) => Number.parseInt(value, 10))
      .refine((value) => value >= 1 && value <= 65535, 'API_PORT must be between 1 and 65535.')
      .default(4001),
    MONGODB_URI: z
      .string()
      .trim()
      .min(1, 'MONGODB_URI is required.')
      .regex(MONGODB_URI_PATTERN, 'MONGODB_URI must start with mongodb:// or mongodb+srv://.'),
    STOREFRONT_ORIGIN: z
      .string()
      .trim()
      .refine(isValidOrigin, 'STOREFRONT_ORIGIN must be a valid http(s) origin.')
      .default('http://localhost:5174'),
    ADMIN_ORIGIN: z
      .string()
      .trim()
      .refine(isValidOrigin, 'ADMIN_ORIGIN must be a valid http(s) origin.')
      .default('http://localhost:5175'),
    PAYMENT_SIMULATOR_ENABLED: z
      .string()
      .trim()
      .default('true')
      .refine((value) => value === 'true', 'PAYMENT_SIMULATOR_ENABLED must be true.')
      .transform(() => true as const),
    PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION: booleanFlagSchema.default(true),
    PAYMENT_SIMULATOR_DEFAULT_SCENARIO: z.enum(PAYMENT_SCENARIOS).default('APPROVE'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && data.PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION) {
      ctx.addIssue({
        code: 'custom',
        path: ['PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION'],
        message: 'Scenario selection must be false in production.',
      });
    }
  })
  .transform((data) => ({
    ...data,
    LOG_LEVEL: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
  }));

export type RuntimeEnv = z.infer<typeof envSchema>;

let envBootstrapped = false;

export function bootstrapDotenv(): void {
  if (envBootstrapped || process.env['NODE_ENV'] === 'test') {
    return;
  }
  envBootstrapped = true;

  const currentDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [resolve(process.cwd(), '.env'), resolve(currentDir, '../../../../.env')];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      dotenv.config({ path: candidate, quiet: true });
      break;
    }
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): RuntimeEnv {
  const result = envSchema.safeParse({
    NODE_ENV: source['NODE_ENV'],
    API_HOST: source['API_HOST'],
    API_PORT: source['API_PORT'],
    MONGODB_URI: source['MONGODB_URI'],
    STOREFRONT_ORIGIN: source['STOREFRONT_ORIGIN'],
    ADMIN_ORIGIN: source['ADMIN_ORIGIN'],
    PAYMENT_SIMULATOR_ENABLED: source['PAYMENT_SIMULATOR_ENABLED'],
    PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION:
      source['PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION'],
    PAYMENT_SIMULATOR_DEFAULT_SCENARIO: source['PAYMENT_SIMULATOR_DEFAULT_SCENARIO'],
    LOG_LEVEL: source['LOG_LEVEL'],
  });

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid API environment configuration: ${details}`);
  }

  return result.data;
}

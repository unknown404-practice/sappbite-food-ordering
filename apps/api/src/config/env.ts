import { existsSync, readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAYMENT_SCENARIOS } from '@sappbite/contracts';
import dotenv from 'dotenv';
import { z } from 'zod';

const BASE_10_PORT_PATTERN = /^[1-9]\d{0,4}$/;
const BASE_10_POSITIVE_INT_PATTERN = /^[1-9]\d*$/;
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
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters.')
      .refine(
        (value) => value.trim().length >= 32,
        'JWT_ACCESS_SECRET must contain at least 32 non-whitespace characters.',
      ),
    JWT_ISSUER: z.string().trim().min(1).default('sappbite-api'),
    JWT_AUDIENCE: z.string().trim().min(1).default('sappbite-clients'),
    JWT_ACCESS_TTL_SECONDS: z
      .string()
      .trim()
      .regex(BASE_10_POSITIVE_INT_PATTERN, 'JWT_ACCESS_TTL_SECONDS must be a positive integer.')
      .transform((value) => Number.parseInt(value, 10))
      .refine(
        (value) => value >= 60 && value <= 3600,
        'JWT_ACCESS_TTL_SECONDS must be between 60 and 3600.',
      )
      .default(900),
    REFRESH_TOKEN_SECRET: z
      .string()
      .min(32, 'REFRESH_TOKEN_SECRET must be at least 32 characters.')
      .refine(
        (value) => value.trim().length >= 32,
        'REFRESH_TOKEN_SECRET must contain at least 32 non-whitespace characters.',
      ),
    REFRESH_TOKEN_TTL_DAYS: z
      .string()
      .trim()
      .regex(BASE_10_POSITIVE_INT_PATTERN, 'REFRESH_TOKEN_TTL_DAYS must be a positive integer.')
      .transform((value) => Number.parseInt(value, 10))
      .refine(
        (value) => value >= 1 && value <= 30,
        'REFRESH_TOKEN_TTL_DAYS must be between 1 and 30.',
      )
      .default(7),
    SEED_ADMIN_EMAIL: z.string().trim().optional(),
    SEED_ADMIN_PASSWORD: z.string().optional(),
    ADMIN_REGISTRATION_INVITE_SECRET: z.string().trim().min(16).optional(),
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
    UPLOAD_DIR: z
      .string()
      .trim()
      .min(1, 'UPLOAD_DIR must not be empty.')
      .refine((value) => !value.includes('\0'), 'UPLOAD_DIR must not contain null bytes.')
      .default('uploads'),
    MAX_UPLOAD_BYTES: z
      .string()
      .trim()
      .regex(BASE_10_POSITIVE_INT_PATTERN, 'MAX_UPLOAD_BYTES must be a positive integer.')
      .transform((value) => Number.parseInt(value, 10))
      .refine(
        (value) => value >= 1024 && value <= 20_971_520,
        'MAX_UPLOAD_BYTES must be between 1024 and 20971520 bytes.',
      )
      .default(5_242_880),
    PAYMENT_SIMULATOR_ENABLED: booleanFlagSchema.default(true),
    PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION: booleanFlagSchema.default(true),
    PAYMENT_SIMULATOR_DEFAULT_SCENARIO: z.enum(PAYMENT_SCENARIOS).default('APPROVE'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.JWT_ACCESS_SECRET === data.REFRESH_TOKEN_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['REFRESH_TOKEN_SECRET'],
        message: 'REFRESH_TOKEN_SECRET must be different from JWT_ACCESS_SECRET.',
      });
    }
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

export function resolveUploadDir(uploadDir: string): string {
  if (isAbsolute(uploadDir)) {
    return resolve(uploadDir);
  }
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const apiPackageRoot = resolve(currentDir, '../..');
  return resolve(apiPackageRoot, uploadDir);
}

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

function resolveSecretValue(source: NodeJS.ProcessEnv, key: string): string | undefined {
  const directValue = source[key];
  if (directValue !== undefined && directValue.trim().length > 0) {
    return directValue;
  }

  const fileVarKey = `${key}_FILE`;
  const filePath = source[fileVarKey]?.trim();
  if (!filePath) {
    return directValue;
  }

  try {
    return readFileSync(filePath, 'utf8').replace(/[\r\n]+$/, '');
  } catch {
    throw new Error(`Invalid API environment configuration: ${fileVarKey} could not be read.`);
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): RuntimeEnv {
  const result = envSchema.safeParse({
    NODE_ENV: source['NODE_ENV'],
    API_HOST: source['API_HOST'],
    API_PORT: source['API_PORT'] ?? source['PORT'],
    MONGODB_URI: resolveSecretValue(source, 'MONGODB_URI'),
    JWT_ACCESS_SECRET: resolveSecretValue(source, 'JWT_ACCESS_SECRET'),
    JWT_ISSUER: source['JWT_ISSUER'],
    JWT_AUDIENCE: source['JWT_AUDIENCE'],
    JWT_ACCESS_TTL_SECONDS: source['JWT_ACCESS_TTL_SECONDS'],
    REFRESH_TOKEN_SECRET: resolveSecretValue(source, 'REFRESH_TOKEN_SECRET'),
    REFRESH_TOKEN_TTL_DAYS: source['REFRESH_TOKEN_TTL_DAYS'],
    SEED_ADMIN_EMAIL: source['SEED_ADMIN_EMAIL'],
    SEED_ADMIN_PASSWORD: resolveSecretValue(source, 'SEED_ADMIN_PASSWORD'),
    ADMIN_REGISTRATION_INVITE_SECRET: resolveSecretValue(
      source,
      'ADMIN_REGISTRATION_INVITE_SECRET',
    ),
    STOREFRONT_ORIGIN: source['STOREFRONT_ORIGIN'],
    ADMIN_ORIGIN: source['ADMIN_ORIGIN'],
    UPLOAD_DIR: source['UPLOAD_DIR'],
    MAX_UPLOAD_BYTES: source['MAX_UPLOAD_BYTES'],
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

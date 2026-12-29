import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const BASE_VALID_ENV = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/sappbite_test',
  JWT_ACCESS_SECRET: 'test-jwt-access-secret-minimum-32-characters',
  REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-minimum-32-chars',
};

describe('API runtime env validation', () => {
  it('uses safe defaults when optional variables are omitted', () => {
    expect(loadEnv(BASE_VALID_ENV)).toEqual({
      NODE_ENV: 'development',
      API_HOST: '127.0.0.1',
      API_PORT: 4001,
      MONGODB_URI: 'mongodb://127.0.0.1:27017/sappbite_test',
      JWT_ACCESS_SECRET: 'test-jwt-access-secret-minimum-32-characters',
      JWT_ISSUER: 'sappbite-api',
      JWT_AUDIENCE: 'sappbite-clients',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TOKEN_SECRET: 'test-refresh-token-secret-minimum-32-chars',
      REFRESH_TOKEN_TTL_DAYS: 7,
      SEED_ADMIN_EMAIL: undefined,
      SEED_ADMIN_PASSWORD: undefined,
      ADMIN_REGISTRATION_INVITE_SECRET: undefined,
      STOREFRONT_ORIGIN: 'http://localhost:5174',
      ADMIN_ORIGIN: 'http://localhost:5175',
      UPLOAD_DIR: 'uploads',
      MAX_UPLOAD_BYTES: 5_242_880,
      PAYMENT_SIMULATOR_ENABLED: true,
      PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION: true,
      PAYMENT_SIMULATOR_DEFAULT_SCENARIO: 'APPROVE',
      LOG_LEVEL: 'info',
    });
  });

  it('parses valid explicit production values', () => {
    expect(
      loadEnv({
        NODE_ENV: 'production',
        API_HOST: '0.0.0.0',
        API_PORT: '8080',
        MONGODB_URI: 'mongodb+srv://cluster.example.net/sappbite_prod',
        JWT_ACCESS_SECRET: 'prod-jwt-access-secret-minimum-32-characters',
        JWT_ISSUER: 'sappbite-prod-api',
        JWT_AUDIENCE: 'sappbite-prod-clients',
        JWT_ACCESS_TTL_SECONDS: '600',
        REFRESH_TOKEN_SECRET: 'prod-refresh-token-secret-minimum-32-chars',
        REFRESH_TOKEN_TTL_DAYS: '14',
        STOREFRONT_ORIGIN: 'https://sappbite.example.com',
        ADMIN_ORIGIN: 'https://admin.sappbite.example.com',
        PAYMENT_SIMULATOR_ENABLED: 'true',
        PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION: 'false',
        PAYMENT_SIMULATOR_DEFAULT_SCENARIO: 'DECLINE',
        LOG_LEVEL: 'warn',
      }),
    ).toEqual({
      NODE_ENV: 'production',
      API_HOST: '0.0.0.0',
      API_PORT: 8080,
      MONGODB_URI: 'mongodb+srv://cluster.example.net/sappbite_prod',
      JWT_ACCESS_SECRET: 'prod-jwt-access-secret-minimum-32-characters',
      JWT_ISSUER: 'sappbite-prod-api',
      JWT_AUDIENCE: 'sappbite-prod-clients',
      JWT_ACCESS_TTL_SECONDS: 600,
      REFRESH_TOKEN_SECRET: 'prod-refresh-token-secret-minimum-32-chars',
      REFRESH_TOKEN_TTL_DAYS: 14,
      SEED_ADMIN_EMAIL: undefined,
      SEED_ADMIN_PASSWORD: undefined,
      ADMIN_REGISTRATION_INVITE_SECRET: undefined,
      STOREFRONT_ORIGIN: 'https://sappbite.example.com',
      ADMIN_ORIGIN: 'https://admin.sappbite.example.com',
      UPLOAD_DIR: 'uploads',
      MAX_UPLOAD_BYTES: 5_242_880,
      PAYMENT_SIMULATOR_ENABLED: true,
      PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION: false,
      PAYMENT_SIMULATOR_DEFAULT_SCENARIO: 'DECLINE',
      LOG_LEVEL: 'warn',
    });
  });

  it('rejects missing or invalid MONGODB_URI', () => {
    expect(() => loadEnv({})).toThrow('MONGODB_URI');
    expect(() => loadEnv({ MONGODB_URI: 'http://localhost:27017' })).toThrow('MONGODB_URI');
    expect(() => loadEnv({ MONGODB_URI: '   ' })).toThrow('MONGODB_URI');
  });

  it('supports toggling PAYMENT_SIMULATOR_ENABLED and rejects scenario selection in production', () => {
    expect(
      loadEnv({ ...BASE_VALID_ENV, PAYMENT_SIMULATOR_ENABLED: 'true' }).PAYMENT_SIMULATOR_ENABLED,
    ).toBe(true);
    expect(
      loadEnv({ ...BASE_VALID_ENV, PAYMENT_SIMULATOR_ENABLED: 'false' }).PAYMENT_SIMULATOR_ENABLED,
    ).toBe(false);
    expect(() => loadEnv({ ...BASE_VALID_ENV, PAYMENT_SIMULATOR_ENABLED: 'invalid' })).toThrow(
      'PAYMENT_SIMULATOR_ENABLED',
    );
    expect(() =>
      loadEnv({
        ...BASE_VALID_ENV,
        NODE_ENV: 'production',
        PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION: 'true',
      }),
    ).toThrow('PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION');
  });

  it('rejects invalid CORS origin values', () => {
    expect(() =>
      loadEnv({ ...BASE_VALID_ENV, STOREFRONT_ORIGIN: 'http://localhost:5174/' }),
    ).toThrow('STOREFRONT_ORIGIN');
    expect(() => loadEnv({ ...BASE_VALID_ENV, ADMIN_ORIGIN: 'ftp://admin.local' })).toThrow(
      'ADMIN_ORIGIN',
    );
  });

  it.each([
    '0',
    '-1',
    '4001.5',
    '4001.0',
    '04001',
    '0x10',
    '0o10',
    '0b10',
    '1e3',
    '+4001',
    '70000',
    'abc',
    '',
    '   ',
  ])('rejects invalid API_PORT value: %s', (port) => {
    expect(() => loadEnv({ ...BASE_VALID_ENV, API_PORT: port })).toThrow('API_PORT');
  });

  it('trims valid base-10 API_PORT and accepts IPv6 hosts', () => {
    const parsed = loadEnv({ ...BASE_VALID_ENV, API_PORT: ' 4001 ', API_HOST: '::1' });
    expect(parsed.API_HOST).toBe('::1');
    expect(parsed.API_PORT).toBe(4001);
  });

  it.each([
    '',
    '   ',
    '127.0.0.1 extra',
    'http://127.0.0.1',
    'http:127.0.0.1',
    '[::1]',
    '127.0.0.1:4001',
    '127.0.0.1/path',
    'localhost?x=1',
    'localhost#frag',
    '999.999.999.999',
  ])('rejects invalid API_HOST value: %s', (host) => {
    expect(() => loadEnv({ ...BASE_VALID_ENV, API_HOST: host })).toThrow('API_HOST');
  });

  it('accepts valid DNS hostnames for API_HOST', () => {
    expect(loadEnv({ ...BASE_VALID_ENV, API_HOST: 'localhost' }).API_HOST).toBe('localhost');
    expect(loadEnv({ ...BASE_VALID_ENV, API_HOST: 'api.internal' }).API_HOST).toBe('api.internal');
  });

  it('rejects unsupported NODE_ENV values', () => {
    expect(() => loadEnv({ ...BASE_VALID_ENV, NODE_ENV: 'staging' })).toThrow('NODE_ENV');
  });

  it('rejects missing, short, whitespace-only, or identical JWT and refresh secrets', () => {
    expect(() => loadEnv({ ...BASE_VALID_ENV, JWT_ACCESS_SECRET: 'too-short' })).toThrow(
      'JWT_ACCESS_SECRET',
    );
    expect(() => loadEnv({ ...BASE_VALID_ENV, REFRESH_TOKEN_SECRET: 'too-short' })).toThrow(
      'REFRESH_TOKEN_SECRET',
    );
    expect(() => loadEnv({ ...BASE_VALID_ENV, JWT_ACCESS_SECRET: ' '.repeat(32) })).toThrow(
      'JWT_ACCESS_SECRET',
    );
    expect(() => loadEnv({ ...BASE_VALID_ENV, REFRESH_TOKEN_SECRET: ' '.repeat(32) })).toThrow(
      'REFRESH_TOKEN_SECRET',
    );
    expect(() =>
      loadEnv({
        ...BASE_VALID_ENV,
        REFRESH_TOKEN_SECRET: BASE_VALID_ENV.JWT_ACCESS_SECRET,
      }),
    ).toThrow('REFRESH_TOKEN_SECRET must be different from JWT_ACCESS_SECRET');
  });

  it('rejects out-of-range JWT_ACCESS_TTL_SECONDS and REFRESH_TOKEN_TTL_DAYS', () => {
    expect(() => loadEnv({ ...BASE_VALID_ENV, JWT_ACCESS_TTL_SECONDS: '30' })).toThrow(
      'JWT_ACCESS_TTL_SECONDS',
    );
    expect(() => loadEnv({ ...BASE_VALID_ENV, REFRESH_TOKEN_TTL_DAYS: '31' })).toThrow(
      'REFRESH_TOKEN_TTL_DAYS',
    );
  });

  it('validates UPLOAD_DIR and MAX_UPLOAD_BYTES defaults and bounds', () => {
    const defaults = loadEnv(BASE_VALID_ENV);
    expect(defaults.UPLOAD_DIR).toBe('uploads');
    expect(defaults.MAX_UPLOAD_BYTES).toBe(5_242_880);

    expect(() => loadEnv({ ...BASE_VALID_ENV, UPLOAD_DIR: '   ' })).toThrow('UPLOAD_DIR');
    expect(() => loadEnv({ ...BASE_VALID_ENV, MAX_UPLOAD_BYTES: '500' })).toThrow(
      'MAX_UPLOAD_BYTES',
    );
    expect(() => loadEnv({ ...BASE_VALID_ENV, MAX_UPLOAD_BYTES: '99999999' })).toThrow(
      'MAX_UPLOAD_BYTES',
    );
  });

  it('loads secrets from *_FILE when direct env variables are omitted or empty', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sappbite-env-secrets-'));
    try {
      const accessFile = join(dir, 'jwt_access.txt');
      const refreshFile = join(dir, 'jwt_refresh.txt');
      writeFileSync(accessFile, 'file-jwt-access-secret-minimum-32-characters\r\n', 'utf8');
      writeFileSync(refreshFile, 'file-refresh-token-secret-minimum-32-chars\n', 'utf8');

      const parsed = loadEnv({
        MONGODB_URI: BASE_VALID_ENV.MONGODB_URI,
        JWT_ACCESS_SECRET: '',
        JWT_ACCESS_SECRET_FILE: accessFile,
        REFRESH_TOKEN_SECRET_FILE: refreshFile,
      });

      expect(parsed.JWT_ACCESS_SECRET).toBe('file-jwt-access-secret-minimum-32-characters');
      expect(parsed.REFRESH_TOKEN_SECRET).toBe('file-refresh-token-secret-minimum-32-chars');

      const directTakesPrecedence = loadEnv({
        ...BASE_VALID_ENV,
        JWT_ACCESS_SECRET_FILE: join(dir, 'does-not-exist.txt'),
      });
      expect(directTakesPrecedence.JWT_ACCESS_SECRET).toBe(BASE_VALID_ENV.JWT_ACCESS_SECRET);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('throws a clear non-secret error when *_FILE cannot be read', () => {
    expect(() =>
      loadEnv({
        MONGODB_URI: BASE_VALID_ENV.MONGODB_URI,
        JWT_ACCESS_SECRET_FILE: '/nonexistent/path/jwt_access_secret.txt',
        REFRESH_TOKEN_SECRET: BASE_VALID_ENV.REFRESH_TOKEN_SECRET,
      }),
    ).toThrow('JWT_ACCESS_SECRET_FILE could not be read');
  });

  it('uses platform PORT when API_PORT is omitted and prefers explicit API_PORT', () => {
    expect(loadEnv({ ...BASE_VALID_ENV, PORT: '10000' }).API_PORT).toBe(10_000);
    expect(loadEnv({ ...BASE_VALID_ENV, PORT: '10000', API_PORT: '8080' }).API_PORT).toBe(8080);
  });
});

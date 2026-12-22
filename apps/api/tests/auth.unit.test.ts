import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/modules/auth/password.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  verifyAccessToken,
  type AuthTokenConfig,
} from '../src/modules/auth/tokens.js';

const TOKEN_CONFIG: AuthTokenConfig = {
  accessSecret: 'unit-test-access-secret-minimum-32-chars',
  issuer: 'sappbite-api',
  audience: 'sappbite-clients',
  accessTtlSeconds: 900,
  refreshSecret: 'unit-test-refresh-secret-minimum-32-chars',
  refreshTtlDays: 7,
};

describe('Auth crypto primitives (Argon2id & HS256 JWT)', () => {
  it('hashes and verifies passwords with Argon2id PHC format and unique salts', async () => {
    const hash1 = await hashPassword('SecretPass123');
    const hash2 = await hashPassword('SecretPass123');

    expect(hash1).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/u);
    expect(hash1).not.toBe(hash2);
    await expect(verifyPassword('SecretPass123', hash1)).resolves.toBe(true);
    await expect(verifyPassword('WrongPass123', hash1)).resolves.toBe(false);
    await expect(verifyPassword('SecretPass123', 'not-a-valid-phc-hash')).resolves.toBe(false);
  });

  it('signs and verifies HS256 access tokens with strict claim checks', () => {
    const now = 1_750_000_000;
    const { token, expiresInSeconds } = signAccessToken(
      { sub: '65a000000000000000000001', role: 'customer' },
      TOKEN_CONFIG,
      now,
    );

    expect(expiresInSeconds).toBe(900);
    const claims = verifyAccessToken(token, TOKEN_CONFIG, now + 10);
    expect(claims.sub).toBe('65a000000000000000000001');
    expect(claims.role).toBe('customer');
    expect(claims.iss).toBe('sappbite-api');
    expect(claims.aud).toBe('sappbite-clients');

    // Expired
    expect(() => verifyAccessToken(token, TOKEN_CONFIG, now + 901)).toThrow('Authentication token');

    // Wrong secret
    expect(() =>
      verifyAccessToken(
        token,
        { ...TOKEN_CONFIG, accessSecret: 'different-access-secret-minimum-32-chars' },
        now + 10,
      ),
    ).toThrow('Authentication token');

    // Wrong issuer
    expect(() =>
      verifyAccessToken(token, { ...TOKEN_CONFIG, issuer: 'other-issuer' }, now + 10),
    ).toThrow('Authentication token');

    // exp <= iat rejected even if exp > now
    const inverted = signAccessToken(
      { sub: '65a000000000000000000001', role: 'customer' },
      { ...TOKEN_CONFIG, accessTtlSeconds: 0 },
      now + 100,
    );
    expect(() => verifyAccessToken(inverted.token, TOKEN_CONFIG, now + 90)).toThrow(
      'Authentication token',
    );

    // alg: none attack
    const [, payloadPart] = token.split('.');
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    expect(() =>
      verifyAccessToken(`${noneHeader}.${payloadPart}.`, TOKEN_CONFIG, now + 10),
    ).toThrow('Authentication token');
  });

  it('generates high-entropy refresh tokens and deterministic HMAC hashes', () => {
    const raw1 = generateRefreshToken();
    const raw2 = generateRefreshToken();
    expect(raw1).not.toBe(raw2);
    expect(raw1.length).toBeGreaterThanOrEqual(64);

    const hash1 = hashRefreshToken(raw1, TOKEN_CONFIG.refreshSecret);
    const hash1Again = hashRefreshToken(raw1, TOKEN_CONFIG.refreshSecret);
    const hash2 = hashRefreshToken(raw2, TOKEN_CONFIG.refreshSecret);
    expect(hash1).toBe(hash1Again);
    expect(hash1).not.toBe(hash2);
  });
});

import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { USER_ROLES, type UserRole } from '@sappbite/contracts';
import { AppError } from '../../middleware/error-handler.js';

export interface AuthTokenConfig {
  accessSecret: string;
  issuer: string;
  audience: string;
  accessTtlSeconds: number;
  refreshSecret: string;
  refreshTtlDays: number;
}

export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  sid?: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
  jti: string;
}

const JWT_HEADER_ENCODED = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
  'base64url',
);
const ALLOWED_ROLES = new Set<string>(USER_ROLES);
const CLOCK_SKEW_SECONDS = 30;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeBase64UrlJson(segment: string): unknown {
  if (!/^[A-Za-z0-9_-]+$/u.test(segment)) {
    return null;
  }
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function signAccessToken(
  payload: { sub: string; role: UserRole; sid?: string },
  config: AuthTokenConfig,
  nowSeconds = Math.floor(Date.now() / 1000),
): { token: string; expiresInSeconds: number } {
  const claims: AccessTokenClaims = {
    sub: payload.sub,
    role: payload.role,
    ...(payload.sid !== undefined ? { sid: payload.sid } : {}),
    iss: config.issuer,
    aud: config.audience,
    iat: nowSeconds,
    exp: nowSeconds + config.accessTtlSeconds,
    jti: randomUUID(),
  };

  const payloadEncoded = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signingInput = `${JWT_HEADER_ENCODED}.${payloadEncoded}`;
  const signature = createHmac('sha256', config.accessSecret)
    .update(signingInput)
    .digest('base64url');

  return {
    token: `${signingInput}.${signature}`,
    expiresInSeconds: config.accessTtlSeconds,
  };
}

export function verifyAccessToken(
  token: string,
  config: AuthTokenConfig,
  nowSeconds = Math.floor(Date.now() / 1000),
): AccessTokenClaims {
  const unauthorized = () =>
    new AppError(401, 'UNAUTHORIZED', 'Authentication token is invalid or expired.');

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw unauthorized();
  }

  const [headerEncoded, payloadEncoded, signatureEncoded] = parts;
  if (!headerEncoded || !payloadEncoded || !signatureEncoded) {
    throw unauthorized();
  }

  const header = decodeBase64UrlJson(headerEncoded);
  if (!isRecord(header) || header['alg'] !== 'HS256' || header['typ'] !== 'JWT') {
    throw unauthorized();
  }

  if (!/^[A-Za-z0-9_-]+$/u.test(signatureEncoded)) {
    throw unauthorized();
  }

  const expectedSignature = createHmac('sha256', config.accessSecret)
    .update(`${headerEncoded}.${payloadEncoded}`)
    .digest();

  const providedSignature = Buffer.from(signatureEncoded, 'base64url');
  if (
    providedSignature.length !== expectedSignature.length ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    throw unauthorized();
  }

  const payload = decodeBase64UrlJson(payloadEncoded);
  if (!isRecord(payload)) {
    throw unauthorized();
  }

  const sub = payload['sub'];
  const role = payload['role'];
  const sid = payload['sid'];
  const iss = payload['iss'];
  const aud = payload['aud'];
  const iat = payload['iat'];
  const exp = payload['exp'];
  const jti = payload['jti'];

  if (
    typeof sub !== 'string' ||
    sub.length === 0 ||
    typeof role !== 'string' ||
    !ALLOWED_ROLES.has(role) ||
    (sid !== undefined && (typeof sid !== 'string' || sid.length === 0)) ||
    iss !== config.issuer ||
    aud !== config.audience ||
    typeof iat !== 'number' ||
    !Number.isFinite(iat) ||
    typeof exp !== 'number' ||
    !Number.isFinite(exp) ||
    typeof jti !== 'string' ||
    jti.length === 0
  ) {
    throw unauthorized();
  }

  if (iat > nowSeconds + CLOCK_SKEW_SECONDS || exp <= nowSeconds || exp <= iat) {
    throw unauthorized();
  }

  return {
    sub,
    role: role as UserRole,
    ...(sid !== undefined ? { sid } : {}),
    iss,
    aud,
    iat,
    exp,
    jti,
  };
}

export function generateRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token: string, refreshSecret: string): string {
  return createHmac('sha256', refreshSecret).update(token).digest('hex');
}

import {
  API_PREFIX,
  loginRequestSchema,
  registerRequestSchema,
  type ApiSuccessResponse,
  type AuthMeData,
  type AuthSessionData,
  type LogoutData,
} from '@sappbite/contracts';
import { Router, type CookieOptions, type Request, type Response } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { createRequireAuth, getAuthContext } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { getRequestId } from '../../middleware/request-id.js';
import {
  getCurrentUserProfile,
  loginUser,
  logoutUserSession,
  refreshUserSession,
  registerCustomer,
  type SessionClientMetadata,
} from './auth.service.js';
import type { AuthTokenConfig } from './tokens.js';

export const REFRESH_COOKIE_NAME = 'sappbite_refresh';

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const parsed = Object.create(null) as Record<string, string>;
  if (!cookieHeader) {
    return parsed;
  }

  for (const segment of cookieHeader.split(';')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = segment.slice(0, eqIndex).trim();
    const rawValue = segment.slice(eqIndex + 1).trim();
    if (!name) {
      continue;
    }
    try {
      parsed[name] = decodeURIComponent(rawValue);
    } catch {
      parsed[name] = rawValue;
    }
  }
  return parsed;
}

function getRefreshCookie(req: Request): string | undefined {
  const token = parseCookieHeader(req.headers.cookie)[REFRESH_COOKIE_NAME];
  if (!token || token.length > 512) {
    return undefined;
  }
  return token;
}

function getRefreshCookieOptions(
  environment: 'development' | 'test' | 'production',
  maxAgeMs?: number,
): CookieOptions {
  const base: CookieOptions = {
    httpOnly: true,
    secure: environment === 'production',
    sameSite: 'lax',
    path: `${API_PREFIX}/auth`,
  };
  if (maxAgeMs !== undefined) {
    base.maxAge = maxAgeMs;
  }
  return base;
}

function setRefreshCookie(
  res: Response,
  token: string,
  expiresAt: Date,
  environment: 'development' | 'test' | 'production',
): void {
  const maxAgeMs = Math.max(0, expiresAt.getTime() - Date.now());
  res.cookie(REFRESH_COOKIE_NAME, token, getRefreshCookieOptions(environment, maxAgeMs));
}

function clearRefreshCookie(
  res: Response,
  environment: 'development' | 'test' | 'production',
): void {
  res.clearCookie(REFRESH_COOKIE_NAME, getRefreshCookieOptions(environment));
}

function getClientMetadata(req: Request): SessionClientMetadata {
  const userAgent = req.get('user-agent');
  const ipAddress = req.ip ?? req.socket.remoteAddress;
  return {
    ...(userAgent ? { userAgent } : {}),
    ...(ipAddress ? { ipAddress } : {}),
  };
}

export interface CreateAuthRouterOptions {
  environment: 'development' | 'test' | 'production';
  tokenConfig: AuthTokenConfig;
  rateLimitMax?: {
    register?: number;
    login?: number;
    refresh?: number;
    logout?: number;
  };
}

export function createAuthRouter(options: CreateAuthRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.tokenConfig);

  const registerLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.rateLimitMax?.register ?? 10,
    keyPrefix: 'auth:register',
  });

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.rateLimitMax?.login ?? 15,
    keyPrefix: 'auth:login',
  });

  const refreshLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.rateLimitMax?.refresh ?? 60,
    keyPrefix: 'auth:refresh',
  });

  const logoutLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.rateLimitMax?.logout ?? 60,
    keyPrefix: 'auth:logout',
  });

  router.post('/auth/register', registerLimiter, async (req, res) => {
    const input = parseWithSchema(
      registerRequestSchema,
      req.body,
      'Please check the submitted fields.',
    );
    const result = await registerCustomer(input, getClientMetadata(req), options.tokenConfig);

    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, options.environment);

    const payload: ApiSuccessResponse<AuthSessionData> = {
      success: true,
      data: {
        user: result.user,
        accessToken: result.accessToken,
        expiresInSeconds: result.expiresInSeconds,
      },
      meta: { requestId: getRequestId(res.locals) },
    };

    res.status(201).json(payload);
  });

  router.post('/auth/login', loginLimiter, async (req, res) => {
    const input = parseWithSchema(
      loginRequestSchema,
      req.body,
      'Please check the submitted fields.',
    );
    const result = await loginUser(input, getClientMetadata(req), options.tokenConfig);

    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, options.environment);

    const payload: ApiSuccessResponse<AuthSessionData> = {
      success: true,
      data: {
        user: result.user,
        accessToken: result.accessToken,
        expiresInSeconds: result.expiresInSeconds,
      },
      meta: { requestId: getRequestId(res.locals) },
    };

    res.status(200).json(payload);
  });

  router.post('/auth/refresh', refreshLimiter, async (req, res) => {
    const refreshToken = getRefreshCookie(req);
    try {
      const result = await refreshUserSession(
        refreshToken,
        getClientMetadata(req),
        options.tokenConfig,
      );

      setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, options.environment);

      const payload: ApiSuccessResponse<AuthSessionData> = {
        success: true,
        data: {
          user: result.user,
          accessToken: result.accessToken,
          expiresInSeconds: result.expiresInSeconds,
        },
        meta: { requestId: getRequestId(res.locals) },
      };

      res.status(200).json(payload);
    } catch (error) {
      clearRefreshCookie(res, options.environment);
      throw error;
    }
  });

  router.post('/auth/logout', logoutLimiter, async (req, res) => {
    const refreshToken = getRefreshCookie(req);
    const data = await logoutUserSession(refreshToken, options.tokenConfig);

    clearRefreshCookie(res, options.environment);

    const payload: ApiSuccessResponse<LogoutData> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };

    res.status(200).json(payload);
  });

  router.get('/auth/me', requireAuth, async (req, res) => {
    const auth = getAuthContext(req);
    const user = await getCurrentUserProfile(auth.userId);

    const payload: ApiSuccessResponse<AuthMeData> = {
      success: true,
      data: { user },
      meta: { requestId: getRequestId(res.locals) },
    };

    res.status(200).json(payload);
  });

  return router;
}

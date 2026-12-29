import { timingSafeEqual } from 'node:crypto';
import {
  API_PREFIX,
  adminRegisterRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  type ApiSuccessResponse,
  type AuthMeData,
  type AuthSessionData,
  type LogoutData,
} from '@sappbite/contracts';
import { Router, type CookieOptions, type Request, type Response } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { AppError } from '../../middleware/error-handler.js';
import { createRequireAuth, getAuthContext } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { getRequestId } from '../../middleware/request-id.js';
import {
  getCurrentUserProfile,
  loginUser,
  logoutUserSession,
  refreshUserSession,
  registerAdmin,
  registerCustomer,
  type SessionClientMetadata,
} from './auth.service.js';
import type { AuthTokenConfig } from './tokens.js';

export const REFRESH_COOKIE_NAME = 'sappbite_refresh';
export const ADMIN_REFRESH_COOKIE_NAME = 'sappbite_admin_refresh';

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname === '[::1]'
  );
}

function matchesPortalOrigin(candidateOrigin: string, targetOrigin: string): boolean {
  try {
    const reqUrl = new URL(candidateOrigin);
    const targetUrl = new URL(targetOrigin);
    if (reqUrl.origin === targetUrl.origin) {
      return true;
    }
    return (
      isLoopbackHost(reqUrl.hostname) &&
      isLoopbackHost(targetUrl.hostname) &&
      reqUrl.protocol === targetUrl.protocol &&
      reqUrl.port === targetUrl.port
    );
  } catch {
    return false;
  }
}

function getRequestOriginOrRefererOrigin(req: Request): {
  origin?: string;
  invalidReferer?: boolean;
} {
  const originHeader = req.get('origin')?.trim();
  if (originHeader) {
    return { origin: originHeader };
  }
  const refererHeader = req.get('referer')?.trim();
  if (!refererHeader) {
    return {};
  }
  try {
    const parsed = new URL(refererHeader);
    if (parsed.origin === 'null' || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
      return { invalidReferer: true };
    }
    return { origin: parsed.origin };
  } catch {
    return { invalidReferer: true };
  }
}

function assertCookieCsrfOrigin(
  req: Request,
  environment: 'development' | 'test' | 'production',
  allowedOrigins?: ReadonlySet<string>,
): void {
  const originHeader = req.get('origin')?.trim();
  const { origin, invalidReferer } = getRequestOriginOrRefererOrigin(req);
  if (invalidReferer) {
    throw new AppError(403, 'CSRF_ORIGIN_DENIED', 'Cross-origin request denied.');
  }
  if (origin && allowedOrigins && !allowedOrigins.has(origin)) {
    throw new AppError(403, 'CSRF_ORIGIN_DENIED', 'Cross-origin request denied.');
  }
  if (environment === 'production') {
    const portalHeader = req.get('x-sappbite-portal')?.trim().toLowerCase();
    if (portalHeader !== 'storefront' && portalHeader !== 'admin') {
      throw new AppError(403, 'CSRF_ORIGIN_DENIED', 'Missing or invalid portal header.');
    }
    if (!originHeader && !origin) {
      throw new AppError(403, 'CSRF_ORIGIN_DENIED', 'Missing Origin or Referer header.');
    }
  }
}

interface PortalCookieResolutionOptions {
  storefrontOrigin?: string;
  adminOrigin?: string;
}

function resolveRefreshCookieName(req: Request, options: PortalCookieResolutionOptions): string {
  const portalHeader = req.get('x-sappbite-portal')?.trim().toLowerCase();
  const { origin: requestOrigin } = getRequestOriginOrRefererOrigin(req);

  if (
    requestOrigin &&
    options.storefrontOrigin &&
    options.adminOrigin &&
    options.storefrontOrigin !== options.adminOrigin
  ) {
    const isAdminOrigin = matchesPortalOrigin(requestOrigin, options.adminOrigin);
    const isStorefrontOrigin = matchesPortalOrigin(requestOrigin, options.storefrontOrigin);
    if (portalHeader === 'admin' && isStorefrontOrigin && !isAdminOrigin) {
      throw new AppError(
        403,
        'PORTAL_ORIGIN_MISMATCH',
        'Portal header does not match request origin.',
      );
    }
    if (portalHeader === 'storefront' && isAdminOrigin && !isStorefrontOrigin) {
      throw new AppError(
        403,
        'PORTAL_ORIGIN_MISMATCH',
        'Portal header does not match request origin.',
      );
    }
  }

  if (portalHeader === 'admin') {
    return ADMIN_REFRESH_COOKIE_NAME;
  }
  if (portalHeader === 'storefront') {
    return REFRESH_COOKIE_NAME;
  }
  if (
    requestOrigin &&
    options.adminOrigin &&
    matchesPortalOrigin(requestOrigin, options.adminOrigin)
  ) {
    return ADMIN_REFRESH_COOKIE_NAME;
  }
  return REFRESH_COOKIE_NAME;
}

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

function getRefreshCookie(req: Request, cookieName: string): string | undefined {
  const token = parseCookieHeader(req.headers.cookie)[cookieName];
  if (!token || token.length > 512) {
    return undefined;
  }
  return token;
}

function getRefreshCookieOptions(
  environment: 'development' | 'test' | 'production',
  maxAgeMs?: number,
): CookieOptions {
  const isProduction = environment === 'production';
  const base: CookieOptions = {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    ...(isProduction ? { partitioned: true } : {}),
    path: `${API_PREFIX}/auth`,
  };
  if (maxAgeMs !== undefined) {
    base.maxAge = maxAgeMs;
  }
  return base;
}

function setRefreshCookie(
  res: Response,
  cookieName: string,
  token: string,
  expiresAt: Date,
  environment: 'development' | 'test' | 'production',
): void {
  const maxAgeMs = Math.max(0, expiresAt.getTime() - Date.now());
  res.cookie(cookieName, token, getRefreshCookieOptions(environment, maxAgeMs));
}

function clearRefreshCookie(
  res: Response,
  cookieName: string,
  environment: 'development' | 'test' | 'production',
): void {
  res.clearCookie(cookieName, getRefreshCookieOptions(environment));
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
  allowAdminSelfRegistration?: boolean;
  adminRegistrationInviteSecret?: string;
  storefrontOrigin?: string;
  adminOrigin?: string;
  allowedOrigins?: ReadonlySet<string>;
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
  const portalOptions: PortalCookieResolutionOptions = {
    ...(options.storefrontOrigin ? { storefrontOrigin: options.storefrontOrigin } : {}),
    ...(options.adminOrigin ? { adminOrigin: options.adminOrigin } : {}),
  };

  router.use('/auth', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  const registerLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.rateLimitMax?.register ?? 10,
    keyPrefix: 'auth:register',
  });

  const adminRegisterLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: options.rateLimitMax?.register ?? 10,
    keyPrefix: 'auth:admin-register',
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
    const cookieName = resolveRefreshCookieName(req, portalOptions);
    const input = parseWithSchema(
      registerRequestSchema,
      req.body,
      'Please check the submitted fields.',
    );
    const result = await registerCustomer(input, getClientMetadata(req), options.tokenConfig);

    setRefreshCookie(
      res,
      cookieName,
      result.refreshToken,
      result.refreshExpiresAt,
      options.environment,
    );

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

  router.post('/auth/admin/register', adminRegisterLimiter, async (req, res) => {
    const adminSelfRegisterAllowed =
      options.allowAdminSelfRegistration ?? options.environment === 'test';
    const inviteSecret = options.adminRegistrationInviteSecret;
    const providedInviteSecret = req.get('x-admin-invite-secret');
    const hasValidInvite =
      typeof inviteSecret === 'string' &&
      inviteSecret.length > 0 &&
      typeof providedInviteSecret === 'string' &&
      providedInviteSecret.length === inviteSecret.length &&
      timingSafeEqual(Buffer.from(providedInviteSecret), Buffer.from(inviteSecret));

    if (!adminSelfRegisterAllowed && !hasValidInvite) {
      throw new AppError(
        403,
        'ADMIN_REGISTRATION_DISABLED',
        'Self-service admin registration is disabled.',
      );
    }

    const { origin: requestOrigin } = getRequestOriginOrRefererOrigin(req);
    if (
      requestOrigin &&
      options.storefrontOrigin &&
      options.adminOrigin &&
      options.storefrontOrigin !== options.adminOrigin &&
      matchesPortalOrigin(requestOrigin, options.storefrontOrigin) &&
      !matchesPortalOrigin(requestOrigin, options.adminOrigin)
    ) {
      throw new AppError(
        403,
        'PORTAL_ORIGIN_MISMATCH',
        'Admin registration is not permitted from the storefront origin.',
      );
    }

    const cookieName = resolveRefreshCookieName(req, portalOptions);
    const input = parseWithSchema(
      adminRegisterRequestSchema,
      req.body,
      'Please check the submitted fields.',
    );
    const result = await registerAdmin(input, getClientMetadata(req), options.tokenConfig);

    setRefreshCookie(
      res,
      cookieName,
      result.refreshToken,
      result.refreshExpiresAt,
      options.environment,
    );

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
    const cookieName = resolveRefreshCookieName(req, portalOptions);
    const input = parseWithSchema(
      loginRequestSchema,
      req.body,
      'Please check the submitted fields.',
    );
    const result = await loginUser(input, getClientMetadata(req), options.tokenConfig);

    setRefreshCookie(
      res,
      cookieName,
      result.refreshToken,
      result.refreshExpiresAt,
      options.environment,
    );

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
    assertCookieCsrfOrigin(req, options.environment, options.allowedOrigins);
    const cookieName = resolveRefreshCookieName(req, portalOptions);
    const refreshToken = getRefreshCookie(req, cookieName);
    try {
      const result = await refreshUserSession(
        refreshToken,
        getClientMetadata(req),
        options.tokenConfig,
      );

      setRefreshCookie(
        res,
        cookieName,
        result.refreshToken,
        result.refreshExpiresAt,
        options.environment,
      );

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
      clearRefreshCookie(res, cookieName, options.environment);
      throw error;
    }
  });

  router.post('/auth/logout', logoutLimiter, async (req, res) => {
    assertCookieCsrfOrigin(req, options.environment, options.allowedOrigins);
    const cookieName = resolveRefreshCookieName(req, portalOptions);
    const refreshToken = getRefreshCookie(req, cookieName);
    const data = await logoutUserSession(refreshToken, options.tokenConfig);

    clearRefreshCookie(res, cookieName, options.environment);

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

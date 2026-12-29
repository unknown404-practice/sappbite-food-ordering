import { API_PREFIX } from '@sappbite/contracts';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { resolveUploadDir } from './config/env.js';
import { createLogger } from './infrastructure/logger.js';
import { AppError, createErrorHandler, notFoundHandler } from './middleware/error-handler.js';
import { getRequestId, requestIdMiddleware } from './middleware/request-id.js';
import { createAuthRouter, type CreateAuthRouterOptions } from './modules/auth/auth.routes.js';
import type { AuthTokenConfig } from './modules/auth/tokens.js';
import { createCartRouter } from './modules/cart/cart.routes.js';
import { createAdminFoodsRouter } from './modules/foods/admin-foods.routes.js';
import { createFoodsRouter } from './modules/foods/foods.routes.js';
import { createAdminOrdersRouter } from './modules/orders/admin-orders.routes.js';
import { createOrdersRouter } from './modules/orders/orders.routes.js';
import { createPaymentSimulatorRouter } from './modules/payment-simulator/payment-simulator.controller.js';
import type { PaymentSimulatorConfig } from './modules/payment-simulator/payment-simulator.types.js';
import { createUploadsRouter } from './modules/uploads/uploads.routes.js';
import { createHealthRouter } from './routes/health.js';

const TEST_FALLBACK_AUTH_CONFIG: AuthTokenConfig = {
  accessSecret: 'test-only-fallback-access-secret-min-32-chars',
  issuer: 'sappbite-api',
  audience: 'sappbite-clients',
  accessTtlSeconds: 900,
  refreshSecret: 'test-only-fallback-refresh-secret-min-32-chars',
  refreshTtlDays: 7,
};

export interface CreateAppOptions {
  environment: 'development' | 'test' | 'production';
  allowedOrigins?: readonly string[];
  logger?: Logger;
  auth?: AuthTokenConfig;
  authRateLimitMax?: CreateAuthRouterOptions['rateLimitMax'];
  adminRegistrationInviteSecret?: string;
  uploadDir?: string;
  maxUploadBytes?: number;
  paymentSimulator?: PaymentSimulatorConfig;
  registerExtraRoutes?: (app: Express, authConfig: AuthTokenConfig) => void;
}

function expandAllowedOrigins(
  origins: readonly string[],
  environment: 'development' | 'test' | 'production',
): Set<string> {
  const expanded = new Set<string>(origins);
  if (environment !== 'development') {
    return expanded;
  }

  for (const origin of origins) {
    try {
      const parsed = new URL(origin);
      if (parsed.hostname === 'localhost') {
        parsed.hostname = '127.0.0.1';
        expanded.add(parsed.origin);
      } else if (parsed.hostname === '127.0.0.1') {
        parsed.hostname = 'localhost';
        expanded.add(parsed.origin);
      }
    } catch {
      // Ignore non-URL strings if any
    }
  }

  return expanded;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();
  const logger = options.logger ?? createLogger(options.environment === 'test' ? 'silent' : 'info');
  const allowedOriginSet = expandAllowedOrigins(
    options.allowedOrigins ?? ['http://localhost:5174', 'http://localhost:5175'],
    options.environment,
  );

  app.disable('x-powered-by');
  if (options.environment === 'production') {
    app.set('trust proxy', 1);
  }
  app.use(helmet());
  app.use(requestIdMiddleware);

  app.use((req, res, next) => {
    const startMs = performance.now();
    res.on('finish', () => {
      logger.info(
        {
          requestId: getRequestId(res.locals),
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs: Math.round(performance.now() - startMs),
        },
        'HTTP request completed',
      );
    });
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOriginSet.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'CORS_ORIGIN_DENIED', 'Origin is not allowed by CORS policy.'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Request-Id',
        'Idempotency-Key',
        'X-SappBite-Portal',
      ],
      exposedHeaders: [
        'X-Request-Id',
        'RateLimit-Limit',
        'RateLimit-Remaining',
        'RateLimit-Reset',
        'Retry-After',
      ],
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  const authConfig =
    options.auth ??
    (() => {
      if (options.environment !== 'test') {
        throw new Error('AuthTokenConfig is required in non-test environments.');
      }
      return TEST_FALLBACK_AUTH_CONFIG;
    })();

  const uploadDir = options.uploadDir ?? resolveUploadDir('uploads');
  const maxUploadBytes = options.maxUploadBytes ?? 5_242_880;

  app.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      success: true,
      message: 'SappBite Backend API is connected successfully.',
      meta: {
        requestId: getRequestId(res.locals),
      },
    });
  });

  app.use(API_PREFIX, createHealthRouter(options.environment));
  app.use(
    API_PREFIX,
    createAuthRouter({
      environment: options.environment,
      ...(options.allowedOrigins?.[0] ? { storefrontOrigin: options.allowedOrigins[0] } : {}),
      ...(options.allowedOrigins?.[1] ? { adminOrigin: options.allowedOrigins[1] } : {}),
      allowedOrigins: allowedOriginSet,
      tokenConfig: authConfig,
      ...(options.adminRegistrationInviteSecret
        ? { adminRegistrationInviteSecret: options.adminRegistrationInviteSecret }
        : {}),
      ...(options.authRateLimitMax ? { rateLimitMax: options.authRateLimitMax } : {}),
    }),
  );
  app.use(API_PREFIX, createFoodsRouter());
  app.use(API_PREFIX, createCartRouter({ authConfig }));
  app.use(API_PREFIX, createOrdersRouter({ authConfig }));
  app.use(API_PREFIX, createAdminFoodsRouter({ authConfig, uploadDir }));
  app.use(API_PREFIX, createAdminOrdersRouter({ authConfig }));
  app.use(
    API_PREFIX,
    createPaymentSimulatorRouter({
      authConfig,
      ...(options.paymentSimulator ? { simulatorConfig: options.paymentSimulator } : {}),
    }),
  );
  app.use(API_PREFIX, createUploadsRouter({ authConfig, uploadDir, maxUploadBytes }));

  if (options.registerExtraRoutes) {
    options.registerExtraRoutes(app, authConfig);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(options.environment));

  return app;
}

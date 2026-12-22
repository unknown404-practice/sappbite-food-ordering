import { API_PREFIX } from '@sappbite/contracts';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { createLogger } from './infrastructure/logger.js';
import { AppError, createErrorHandler, notFoundHandler } from './middleware/error-handler.js';
import { getRequestId, requestIdMiddleware } from './middleware/request-id.js';
import { createFoodsRouter } from './modules/foods/foods.routes.js';
import { createHealthRouter } from './routes/health.js';

export interface CreateAppOptions {
  environment: 'development' | 'test' | 'production';
  allowedOrigins?: readonly string[];
  logger?: Logger;
  registerExtraRoutes?: (app: Express) => void;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();
  const logger = options.logger ?? createLogger(options.environment === 'test' ? 'silent' : 'info');
  const allowedOriginSet = new Set(
    options.allowedOrigins ?? ['http://localhost:5174', 'http://localhost:5175'],
  );

  app.disable('x-powered-by');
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
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  app.use(API_PREFIX, createHealthRouter(options.environment));
  app.use(API_PREFIX, createFoodsRouter());

  if (options.registerExtraRoutes) {
    options.registerExtraRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(options.environment));

  return app;
}

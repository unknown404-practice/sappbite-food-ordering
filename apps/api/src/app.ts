import { API_PREFIX } from '@sappbite/contracts';
import express, { type Express } from 'express';
import { createErrorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestIdMiddleware } from './middleware/request-id.js';
import { createHealthRouter } from './routes/health.js';

export interface CreateAppOptions {
  environment: 'development' | 'test' | 'production';
  registerExtraRoutes?: (app: Express) => void;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '1mb' }));

  app.use(API_PREFIX, createHealthRouter(options.environment));

  if (options.registerExtraRoutes) {
    options.registerExtraRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(options.environment));

  return app;
}

import type { Server } from 'node:http';
import { createApp } from './app.js';
import { bootstrapDotenv, loadEnv, resolveUploadDir } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './infrastructure/database.js';
import { createLogger } from './infrastructure/logger.js';
import { ensureModelIndexes } from './models/index.js';
import { cleanupOrphanedFoodImages } from './modules/uploads/uploads.service.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

bootstrapDotenv();
const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);

const displayHost = env.API_HOST.includes(':') ? `[${env.API_HOST}]` : env.API_HOST;

async function start(): Promise<void> {
  let shuttingDown = false;
  let activeServer: Server | null = null;

  function shutdown(signal: NodeJS.Signals): void {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down SappBite API gracefully...');

    const server = activeServer;
    if (!server || !server.listening) {
      void disconnectDatabase().finally(() => process.exit(0));
      return;
    }

    const forceExitTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out; forcing exit.');
      server.closeAllConnections();
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    server.close((error) => {
      clearTimeout(forceExitTimer);
      void disconnectDatabase()
        .catch((dbError: unknown) => {
          const message = dbError instanceof Error ? dbError.message : 'Unknown error';
          logger.error({ errMessage: message }, 'Error disconnecting MongoDB during shutdown.');
        })
        .finally(() => {
          if (error) {
            logger.error({ errMessage: error.message }, 'Error while closing HTTP server.');
            process.exit(1);
          }
          logger.info('SappBite API stopped.');
          process.exit(0);
        });
    });
    server.closeIdleConnections();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  await connectDatabase(env.MONGODB_URI, { logger });
  if (shuttingDown) {
    return;
  }

  await ensureModelIndexes();
  logger.info('Database indexes verified.');
  if (shuttingDown) {
    return;
  }

  const resolvedUploadDir = resolveUploadDir(env.UPLOAD_DIR);
  void cleanupOrphanedFoodImages(resolvedUploadDir)
    .then((result) => {
      if (result.deleted.length > 0) {
        logger.info({ deletedCount: result.deleted.length }, 'Cleaned up orphaned upload files.');
      }
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Unknown cleanup error';
      logger.warn({ errMessage: message }, 'Orphaned upload cleanup failed.');
    });

  const app = createApp({
    environment: env.NODE_ENV,
    allowedOrigins: [env.STOREFRONT_ORIGIN, env.ADMIN_ORIGIN],
    logger,
    uploadDir: resolveUploadDir(env.UPLOAD_DIR),
    maxUploadBytes: env.MAX_UPLOAD_BYTES,
    ...(env.ADMIN_REGISTRATION_INVITE_SECRET
      ? { adminRegistrationInviteSecret: env.ADMIN_REGISTRATION_INVITE_SECRET }
      : {}),
    paymentSimulator: {
      enabled: env.PAYMENT_SIMULATOR_ENABLED,
      allowScenarioSelection: env.PAYMENT_SIMULATOR_ALLOW_SCENARIO_SELECTION,
      defaultScenario: env.PAYMENT_SIMULATOR_DEFAULT_SCENARIO,
    },
    auth: {
      accessSecret: env.JWT_ACCESS_SECRET,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      accessTtlSeconds: env.JWT_ACCESS_TTL_SECONDS,
      refreshSecret: env.REFRESH_TOKEN_SECRET,
      refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
    },
  });

  const server: Server = app.listen(env.API_PORT, env.API_HOST, (error?: Error) => {
    if (error) {
      logger.error(
        { host: displayHost, port: env.API_PORT, errMessage: error.message },
        'Failed to start SappBite API',
      );
      void disconnectDatabase().finally(() => process.exit(1));
      return;
    }
    logger.info(
      {
        host: displayHost,
        port: env.API_PORT,
        environment: env.NODE_ENV,
        paymentMode: 'SIMULATION_ONLY',
      },
      `SappBite API listening on http://${displayHost}:${env.API_PORT}`,
    );
  });
  activeServer = server;
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown startup error';
  logger.error({ errMessage: message }, 'SappBite API failed to start.');
  void disconnectDatabase().finally(() => process.exit(1));
});

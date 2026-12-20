import { createApp } from './app.js';
import { loadEnv } from './config/env.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const env = loadEnv();
const app = createApp({ environment: env.NODE_ENV });

const server = app.listen(env.API_PORT, env.API_HOST, (error?: Error) => {
  if (error) {
    console.error(
      `Failed to start SappBite API on ${env.API_HOST}:${env.API_PORT}: ${error.message}`,
    );
    process.exit(1);
  }
  console.log(
    `SappBite API listening on http://${env.API_HOST}:${env.API_PORT} (env=${env.NODE_ENV}, paymentMode=SIMULATION_ONLY)`,
  );
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down SappBite API gracefully...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  server.close((error) => {
    clearTimeout(forceExitTimer);
    if (error) {
      console.error('Error while closing HTTP server:', error.message);
      process.exit(1);
    }
    console.log('SappBite API stopped.');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

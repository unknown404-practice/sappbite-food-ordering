import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bootstrapDotenv, loadEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../infrastructure/database.js';
import { createLogger } from '../infrastructure/logger.js';
import { FoodModel } from '../models/index.js';

export async function resetLocalFoods(nodeEnv: string): Promise<number> {
  if (nodeEnv.trim().toLowerCase() === 'production') {
    throw new Error('Refusing to run seed reset in production environment.');
  }
  const result = await FoodModel.deleteMany({});
  return result.deletedCount;
}

async function main(): Promise<void> {
  bootstrapDotenv();
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);

  await connectDatabase(env.MONGODB_URI, { logger });
  const deletedCount = await resetLocalFoods(env.NODE_ENV);
  logger.info({ deletedCount }, 'Local food collection reset completed.');
  await disconnectDatabase();
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectExecution) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown reset failure';
    console.error(`Reset failed: ${message}`);
    void disconnectDatabase().finally(() => process.exit(1));
  });
}

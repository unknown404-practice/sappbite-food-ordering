import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bootstrapDotenv, loadEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../infrastructure/database.js';
import { createLogger } from '../infrastructure/logger.js';
import { FoodModel } from '../models/index.js';
import { SEED_FOODS } from './seed-foods.data.js';

export interface SeedResult {
  insertedCount: number;
  matchedCount: number;
  totalSeeded: number;
}

export async function seedFoods(): Promise<SeedResult> {
  await FoodModel.createIndexes();

  const operations = SEED_FOODS.map((food) => ({
    updateOne: {
      filter: { slug: food.slug },
      update: { $setOnInsert: food },
      upsert: true,
    },
  }));

  const result = await FoodModel.bulkWrite(operations, { ordered: false });

  return {
    insertedCount: result.upsertedCount,
    matchedCount: result.matchedCount,
    totalSeeded: SEED_FOODS.length,
  };
}

async function main(): Promise<void> {
  bootstrapDotenv();
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);

  await connectDatabase(env.MONGODB_URI, { logger });
  const result = await seedFoods();
  logger.info(result, 'SappBite food seed completed.');
  await disconnectDatabase();
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectExecution) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown seed failure';
    console.error(`Seed failed: ${message}`);
    void disconnectDatabase().finally(() => process.exit(1));
  });
}

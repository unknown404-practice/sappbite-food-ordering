import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizedEmailSchema, passwordPolicySchema } from '@sappbite/contracts';
import { bootstrapDotenv, loadEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../infrastructure/database.js';
import { createLogger } from '../infrastructure/logger.js';
import { UserModel } from '../models/index.js';
import { hashPassword } from '../modules/auth/password.js';

export interface SeedAdminInput {
  email: string;
  password: string;
  name?: string;
}

export interface SeedAdminResult {
  created: boolean;
  email: string;
}

export async function seedAdminUser(input: SeedAdminInput): Promise<SeedAdminResult> {
  const emailResult = normalizedEmailSchema.safeParse(input.email);
  if (!emailResult.success) {
    const message = emailResult.error.issues.map((issue) => issue.message).join(' ');
    throw new Error(`SEED_ADMIN_EMAIL is invalid: ${message}`);
  }
  const emailNormalized = emailResult.data;

  const passwordResult = passwordPolicySchema.safeParse(input.password);
  if (!passwordResult.success) {
    const message = passwordResult.error.issues.map((issue) => issue.message).join(' ');
    throw new Error(`SEED_ADMIN_PASSWORD does not meet password policy: ${message}`);
  }

  await UserModel.createIndexes();

  const existing = await UserModel.findOne({ emailNormalized }).select('role').lean();
  if (existing) {
    if (existing.role !== 'admin') {
      throw new Error(
        `User ${emailNormalized} already exists with role "${existing.role}"; refusing to escalate via seed.`,
      );
    }
    return { created: false, email: emailNormalized };
  }

  const passwordHash = await hashPassword(passwordResult.data);
  await UserModel.create({
    name: input.name ?? 'SappBite Admin',
    emailNormalized,
    passwordHash,
    role: 'admin',
    isActive: true,
  });

  return { created: true, email: emailNormalized };
}

async function main(): Promise<void> {
  bootstrapDotenv();
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);

  if (!env.SEED_ADMIN_EMAIL || !env.SEED_ADMIN_PASSWORD) {
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be configured to seed admin.');
  }

  await connectDatabase(env.MONGODB_URI, { logger });
  const result = await seedAdminUser({
    email: env.SEED_ADMIN_EMAIL,
    password: env.SEED_ADMIN_PASSWORD,
  });
  logger.info({ created: result.created, email: result.email }, 'SappBite admin seed completed.');
  await disconnectDatabase();
}

const isDirectExecution =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isDirectExecution) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown admin seed failure';
    console.error(`Admin seed failed: ${message}`);
    void disconnectDatabase().finally(() => process.exit(1));
  });
}

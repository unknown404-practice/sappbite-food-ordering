import type { DatabaseReadiness } from '@sappbite/contracts';
import mongoose from 'mongoose';
import type { Logger } from 'pino';

export interface ConnectDatabaseOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  serverSelectionTimeoutMS?: number;
  dbName?: string;
  logger?: Logger;
}

function hasDatabaseNameInUri(uri: string): boolean {
  const schemeIndex = uri.indexOf('://');
  if (schemeIndex === -1) {
    return false;
  }
  const withoutScheme = uri.slice(schemeIndex + 3);
  const queryIndex = withoutScheme.indexOf('?');
  const authorityAndPath = queryIndex === -1 ? withoutScheme : withoutScheme.slice(0, queryIndex);
  const slashIndex = authorityAndPath.indexOf('/');
  if (slashIndex === -1) {
    return false;
  }
  const dbSegment = authorityAndPath.slice(slashIndex + 1).trim();
  return dbSegment.length > 0;
}

function resolveDbName(uri: string, explicitDbName?: string): string | undefined {
  if (explicitDbName) {
    return explicitDbName;
  }
  if (hasDatabaseNameInUri(uri)) {
    return undefined;
  }
  return process.env['NODE_ENV'] === 'test' ? 'sappbite_test' : 'sappbite_dev';
}

const READY_STATE_MAP: Record<number, DatabaseReadiness> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersAttached = false;
let connectionLogger: Logger | undefined;
let inFlightConnect: Promise<typeof mongoose> | null = null;
let disconnectRequested = false;

function normalizePositiveInt(value: number | undefined, fallback: number, min: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.trunc(value));
}

function attachConnectionListeners(): void {
  if (listenersAttached) {
    return;
  }
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    connectionLogger?.info(
      { database: mongoose.connection.name },
      'MongoDB connection established.',
    );
  });

  mongoose.connection.on('disconnected', () => {
    connectionLogger?.warn('MongoDB connection disconnected.');
  });

  mongoose.connection.on('error', (error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown database error';
    connectionLogger?.error({ errMessage: message }, 'MongoDB connection error.');
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getDatabaseReadiness(): DatabaseReadiness {
  return READY_STATE_MAP[mongoose.connection.readyState] ?? 'disconnected';
}

export async function connectDatabase(
  uri: string,
  options: ConnectDatabaseOptions = {},
): Promise<typeof mongoose> {
  const maxAttempts = normalizePositiveInt(options.maxAttempts, 3, 1);
  const baseDelayMs = normalizePositiveInt(options.baseDelayMs, 500, 0);
  const serverSelectionTimeoutMS = normalizePositiveInt(
    options.serverSelectionTimeoutMS,
    5_000,
    100,
  );

  if (options.logger !== undefined) {
    connectionLogger = options.logger;
  }
  attachConnectionListeners();

  if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    return mongoose;
  }

  if (inFlightConnect) {
    return inFlightConnect;
  }

  disconnectRequested = false;

  inFlightConnect = (async () => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (disconnectRequested) {
        throw new Error('MongoDB connection aborted due to disconnect.');
      }
      try {
        const dbName = resolveDbName(uri, options.dbName);
        return await mongoose.connect(uri, {
          ...(dbName ? { dbName } : {}),
          serverSelectionTimeoutMS,
          connectTimeoutMS: 10_000,
          maxPoolSize: 10,
        });
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : 'Connection failed';
        connectionLogger?.warn(
          { attempt, maxAttempts, errMessage: message },
          'MongoDB connection attempt failed.',
        );
        if (attempt < maxAttempts && !disconnectRequested) {
          const delayMs = baseDelayMs * 2 ** (attempt - 1);
          await sleep(delayMs);
        }
      }
    }

    if (disconnectRequested) {
      throw new Error('MongoDB connection aborted due to disconnect.');
    }

    throw lastError instanceof Error ? lastError : new Error('Failed to connect to MongoDB.');
  })().finally(() => {
    inFlightConnect = null;
  });

  return inFlightConnect;
}

export async function disconnectDatabase(): Promise<void> {
  disconnectRequested = true;
  if (inFlightConnect) {
    await inFlightConnect.catch(() => undefined);
  }
  if (mongoose.connection.readyState === mongoose.ConnectionStates.disconnected) {
    return;
  }
  await mongoose.disconnect();
}

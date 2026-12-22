import type { DatabaseReadiness } from '@sappbite/contracts';
import mongoose from 'mongoose';
import type { Logger } from 'pino';

export interface ConnectDatabaseOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  serverSelectionTimeoutMS?: number;
  logger?: Logger;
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
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 500);
  const serverSelectionTimeoutMS = options.serverSelectionTimeoutMS ?? 5_000;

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

  inFlightConnect = (async () => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await mongoose.connect(uri, {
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
        if (attempt < maxAttempts) {
          const delayMs = baseDelayMs * 2 ** (attempt - 1);
          await sleep(delayMs);
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Failed to connect to MongoDB.');
  })().finally(() => {
    inFlightConnect = null;
  });

  return inFlightConnect;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.disconnected) {
    return;
  }
  await mongoose.disconnect();
}

import { PassThrough } from 'node:stream';
import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../src/infrastructure/database.js';
import { createLogger } from '../src/infrastructure/logger.js';

describe('database connection lifecycle and logger redaction', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await disconnectDatabase();
  });

  it('coalesces concurrent connectDatabase calls into a single mongoose.connect attempt', async () => {
    let resolveConnect!: (value: typeof mongoose) => void;
    const connectSpy = vi.spyOn(mongoose, 'connect').mockImplementation(
      () =>
        new Promise<typeof mongoose>((resolve) => {
          resolveConnect = resolve;
        }),
    );

    const first = connectDatabase('mongodb://127.0.0.1:27017/sappbite_test', {
      logger: createLogger('silent'),
    });
    const second = connectDatabase('mongodb://127.0.0.1:27017/sappbite_test', {
      logger: createLogger('silent'),
    });

    expect(connectSpy).toHaveBeenCalledTimes(1);
    resolveConnect(mongoose);
    await expect(Promise.all([first, second])).resolves.toEqual([mongoose, mongoose]);
  });

  it('retries transient connection failures with bounded attempts and succeeds', async () => {
    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('ECONNREFUSED 1'))
      .mockRejectedValueOnce(new Error('ECONNREFUSED 2'))
      .mockResolvedValueOnce(mongoose);

    const result = await connectDatabase('mongodb://127.0.0.1:27017/sappbite_test', {
      maxAttempts: 3,
      baseDelayMs: 0,
      logger: createLogger('silent'),
    });

    expect(result).toBe(mongoose);
    expect(connectSpy).toHaveBeenCalledTimes(3);
  });

  it('normalizes NaN/non-finite/non-positive maxAttempts and throws after exhaustion', async () => {
    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockRejectedValue(new Error('Mongo unreachable'));

    await expect(
      connectDatabase('mongodb://127.0.0.1:27017/sappbite_test', {
        maxAttempts: Number.NaN,
        baseDelayMs: 0,
        logger: createLogger('silent'),
      }),
    ).rejects.toThrow('Mongo unreachable');

    // NaN falls back to default 3 attempts rather than skipping the loop.
    expect(connectSpy).toHaveBeenCalledTimes(3);

    connectSpy.mockClear();

    await expect(
      connectDatabase('mongodb://127.0.0.1:27017/sappbite_test', {
        maxAttempts: 0,
        baseDelayMs: Number.NaN,
        logger: createLogger('silent'),
      }),
    ).rejects.toThrow('Mongo unreachable');

    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it('aborts an in-flight retry loop when disconnectDatabase is called', async () => {
    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(new Error('Transient failure'));

    const connectPromise = connectDatabase('mongodb://127.0.0.1:27017/sappbite_test', {
      maxAttempts: 3,
      baseDelayMs: 50,
      logger: createLogger('silent'),
    });

    // Yield one microtask so attempt 1 fails and enters backoff sleep.
    await Promise.resolve();
    await disconnectDatabase();

    await expect(connectPromise).rejects.toThrow('aborted');
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it('redacts both top-level and nested secret fields in Pino logs', () => {
    const chunks: string[] = [];
    const stream = new PassThrough();
    stream.on('data', (chunk: Buffer) => {
      chunks.push(chunk.toString('utf8'));
    });

    const logger = createLogger('info', stream);
    logger.info(
      {
        password: 'top-secret-password',
        mongodbUri: 'mongodb://user:pass@localhost:27017/db',
        MONGODB_URI: 'mongodb://user:pass@localhost:27017/db',
        nested: {
          passwordHash: 'hash123',
          refreshToken: 'refresh123',
          secret: 's3cr3t',
        },
        req: {
          headers: {
            authorization: 'Bearer abc',
            cookie: 'sid=xyz',
          },
        },
      },
      'Redaction test',
    );

    const output = chunks.join('');
    expect(output).not.toContain('top-secret-password');
    expect(output).not.toContain('mongodb://user:pass@localhost:27017/db');
    expect(output).not.toContain('hash123');
    expect(output).not.toContain('refresh123');
    expect(output).not.toContain('s3cr3t');
    expect(output).not.toContain('Bearer abc');
    expect(output).not.toContain('sid=xyz');
    expect(output).toContain('[REDACTED]');
  });

  it('defaults dbName when URI omits a database path and preserves explicit URI db paths', async () => {
    const connectSpy = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);

    await connectDatabase('mongodb+srv://user:pass@cluster.example.net/?retryWrites=true', {
      logger: createLogger('silent'),
    });
    expect(connectSpy).toHaveBeenLastCalledWith(
      'mongodb+srv://user:pass@cluster.example.net/?retryWrites=true',
      expect.objectContaining({ dbName: 'sappbite_test' }),
    );

    await disconnectDatabase();
    connectSpy.mockClear();

    await connectDatabase('mongodb://127.0.0.1:27017/custom_db', {
      logger: createLogger('silent'),
    });
    const secondOptions = connectSpy.mock.calls[0]?.[1] as Record<string, unknown> | undefined;
    expect(secondOptions?.['dbName']).toBeUndefined();
  });
});

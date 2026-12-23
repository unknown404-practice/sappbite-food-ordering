import { MongoMemoryServer } from 'mongodb-memory-server';

export async function setup(): Promise<void> {
  // Pre-warm the MongoDB 8.0.4 binary in a single process before parallel Vitest workers start
  // to avoid mongodb-memory-server's concurrent Lockfile.unlock race on cold CI runners.
  const server = await MongoMemoryServer.create({
    binary: {
      version: '8.0.4',
    },
  });
  await server.stop();
}

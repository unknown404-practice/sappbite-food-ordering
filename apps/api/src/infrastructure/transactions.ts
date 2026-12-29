import mongoose, { type ClientSession } from 'mongoose';

function isTransactionUnsupportedError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as { code?: unknown; codeName?: unknown; message?: unknown };
  if (candidate.code === 20 || candidate.codeName === 'IllegalOperation') {
    return true;
  }
  const message = typeof candidate.message === 'string' ? candidate.message : '';
  return (
    message.includes('Transaction numbers are only allowed on a replica set member or mongos') ||
    message.includes('does not support transactions')
  );
}

function supportsTransactions(): boolean {
  try {
    const client = mongoose.connection.getClient() as unknown as {
      topology?: { description?: { type?: string } };
    };
    const topologyType = client?.topology?.description?.type;
    return (
      topologyType === 'ReplicaSetWithPrimary' ||
      topologyType === 'ReplicaSetNoPrimary' ||
      topologyType === 'Sharded'
    );
  } catch {
    return false;
  }
}

export async function withOptionalTransaction<T>(
  work: (session: ClientSession | undefined) => Promise<T>,
): Promise<T> {
  if (!supportsTransactions()) {
    return work(undefined);
  }

  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => work(session));
  } catch (error) {
    if (isTransactionUnsupportedError(error)) {
      return await work(undefined);
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

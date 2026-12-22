import { argon2 as argon2Callback, randomBytes, timingSafeEqual } from 'node:crypto';

const ARGON2ID_VERSION = 19;
const ARGON2ID_MEMORY_KIB = 19_456; // OWASP baseline: 19 MiB
const ARGON2ID_PASSES = 2;
const ARGON2ID_PARALLELISM = 1;
const ARGON2ID_SALT_BYTES = 16;
const ARGON2ID_TAG_LENGTH = 32;

// Pre-computed dummy hash (for "SappBite-Dummy-Timing-Guard!1") so failed logins
// for non-existent emails still execute a full Argon2id verification.
export const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

function deriveArgon2id(
  password: string,
  nonce: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2Callback(
      'argon2id',
      {
        message: password,
        nonce,
        memory,
        passes,
        parallelism,
        tagLength,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function toUnpaddedBase64(buffer: Buffer): string {
  return buffer.toString('base64').replace(/=+$/u, '');
}

function fromUnpaddedBase64(encoded: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]+$/u.test(encoded)) {
    return null;
  }
  const paddedLength = encoded.length + ((4 - (encoded.length % 4)) % 4);
  return Buffer.from(encoded.padEnd(paddedLength, '='), 'base64');
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(ARGON2ID_SALT_BYTES);
  const tag = await deriveArgon2id(
    password,
    salt,
    ARGON2ID_MEMORY_KIB,
    ARGON2ID_PASSES,
    ARGON2ID_PARALLELISM,
    ARGON2ID_TAG_LENGTH,
  );

  return `$argon2id$v=${ARGON2ID_VERSION}$m=${ARGON2ID_MEMORY_KIB},t=${ARGON2ID_PASSES},p=${ARGON2ID_PARALLELISM}$${toUnpaddedBase64(salt)}$${toUnpaddedBase64(tag)}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== '' || parts[1] !== 'argon2id') {
    return false;
  }

  const versionPart = parts[2];
  const paramsPart = parts[3];
  const saltPart = parts[4];
  const tagPart = parts[5];
  if (!versionPart || !paramsPart || !saltPart || !tagPart) {
    return false;
  }

  if (versionPart !== `v=${ARGON2ID_VERSION}`) {
    return false;
  }

  const paramMatch = /^m=(\d+),t=(\d+),p=(\d+)$/u.exec(paramsPart);
  if (!paramMatch) {
    return false;
  }

  const memory = Number.parseInt(paramMatch[1] ?? '', 10);
  const passes = Number.parseInt(paramMatch[2] ?? '', 10);
  const parallelism = Number.parseInt(paramMatch[3] ?? '', 10);

  if (
    !Number.isSafeInteger(memory) ||
    memory < 8 ||
    memory > 1_048_576 ||
    !Number.isSafeInteger(passes) ||
    passes < 1 ||
    passes > 64 ||
    !Number.isSafeInteger(parallelism) ||
    parallelism < 1 ||
    parallelism > 16
  ) {
    return false;
  }

  const salt = fromUnpaddedBase64(saltPart);
  const expectedTag = fromUnpaddedBase64(tagPart);
  if (!salt || !expectedTag || salt.length < 8 || expectedTag.length < 16) {
    return false;
  }

  const actualTag = await deriveArgon2id(
    password,
    salt,
    memory,
    passes,
    parallelism,
    expectedTag.length,
  );

  if (actualTag.length !== expectedTag.length) {
    return false;
  }

  return timingSafeEqual(actualTag, expectedTag);
}

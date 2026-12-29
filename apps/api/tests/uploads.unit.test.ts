import { mkdtempSync, rmSync, utimesSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, parse, resolve } from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { createRateLimiter } from '../src/middleware/rate-limit.js';
import {
  cleanupOrphanedFoodImages,
  resolveSafeUploadFilePath,
} from '../src/modules/uploads/uploads.service.js';

describe('resolveSafeUploadFilePath', () => {
  it('resolves valid image keys inside a standard upload directory', () => {
    const uploadDir = resolve('uploads-test-dir');
    const result = resolveSafeUploadFilePath(uploadDir, 'food-123.webp');
    expect(result).toBe(resolve(uploadDir, 'food-123.webp'));
  });

  it('resolves valid image keys when uploadDir is a filesystem root', () => {
    const rootDir = parse(process.cwd()).root;
    const result = resolveSafeUploadFilePath(rootDir, 'food-123.webp');
    expect(result).toBe(resolve(rootDir, 'food-123.webp'));
  });

  it('rejects empty, traversal, separator, and encoded image keys', () => {
    const uploadDir = resolve('uploads-test-dir');
    const invalidKeys = ['', '../secret.webp', 'sub/food.webp', 'sub\\food.webp', 'food%2f.webp'];

    for (const key of invalidKeys) {
      expect(() => resolveSafeUploadFilePath(uploadDir, key)).toThrowError(
        'The provided image key is not valid.',
      );
    }
  });
});

describe('cleanupOrphanedFoodImages (BUG-11)', () => {
  it('deletes stale unreferenced images while preserving referenced and recent files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sappbite-orphan-'));
    try {
      const staleOrphan = join(dir, 'food-stale-orphan.webp');
      const staleReferenced = join(dir, 'food-stale-ref.webp');
      const recentOrphan = join(dir, 'food-recent-orphan.webp');

      writeFileSync(staleOrphan, 'orphan');
      writeFileSync(staleReferenced, 'ref');
      writeFileSync(recentOrphan, 'recent');

      const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
      utimesSync(staleOrphan, oldDate, oldDate);
      utimesSync(staleReferenced, oldDate, oldDate);

      const result = await cleanupOrphanedFoodImages(dir, {
        maxAgeMs: 24 * 60 * 60 * 1000,
        isReferenced: (key) => Promise.resolve(key === 'food-stale-ref.webp'),
      });

      expect(result.deleted).toEqual(['food-stale-orphan.webp']);
      expect(existsSync(staleOrphan)).toBe(false);
      expect(existsSync(staleReferenced)).toBe(true);
      expect(existsSync(recentOrphan)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('createRateLimiter (BUG-10)', () => {
  it('does not evict active rate-limited buckets under >maxBuckets churn', async () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxRequests: 1,
      keyPrefix: 'test',
      maxBuckets: 2,
      keyGenerator: (req) => (req.headers['x-key'] as string) ?? 'unknown',
    });

    const invoke = async (key: string) => {
      const req = { headers: { 'x-key': key }, socket: {} } as unknown as Request;
      const res = { setHeader: vi.fn() } as unknown as Response;
      let capturedErr: unknown;
      const next: NextFunction = (err?: unknown) => {
        capturedErr = err;
      };
      await limiter(req, res, next);
      return capturedErr;
    };

    // Exhaust key-1 and key-2 so both are actively blocked (count = 2 > maxRequests = 1)
    expect(await invoke('key-1')).toBeUndefined();
    expect(await invoke('key-1')).toBeDefined();
    expect(await invoke('key-2')).toBeUndefined();
    expect(await invoke('key-2')).toBeDefined();

    // New key-3 arrives at capacity with all buckets blocked -> fails closed (429) and key-1 remains blocked
    expect(await invoke('key-3')).toBeDefined();
    expect(await invoke('key-1')).toBeDefined();
  });
});

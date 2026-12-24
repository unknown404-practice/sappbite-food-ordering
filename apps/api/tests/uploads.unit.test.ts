import { parse, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveSafeUploadFilePath } from '../src/modules/uploads/uploads.service.js';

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

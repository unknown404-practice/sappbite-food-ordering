import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { isSafeImageKey, type UploadedFoodImageData } from '@sappbite/contracts';
import sharp from 'sharp';
import { AppError } from '../../middleware/error-handler.js';
import { FoodModel, OrderModel } from '../../models/index.js';

export type DetectedImageSignature = 'jpeg' | 'png' | 'webp';

const MAX_IMAGE_DIMENSION = 8192;
const MAX_INPUT_PIXELS = 25_000_000;
const OUTPUT_MAX_DIMENSION = 1200;

const SERVABLE_CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

export function detectImageSignature(buffer: Buffer): DetectedImageSignature | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

export function resolveSafeUploadFilePath(uploadDir: string, imageKey: string): string {
  if (
    !imageKey ||
    imageKey.includes('/') ||
    imageKey.includes('\\') ||
    imageKey.includes('%') ||
    imageKey.includes('..') ||
    !isSafeImageKey(imageKey)
  ) {
    throw new AppError(400, 'INVALID_IMAGE_KEY', 'The provided image key is not valid.');
  }

  const uploadRoot = resolve(uploadDir);
  const uploadPrefix = uploadRoot.endsWith(sep) ? uploadRoot : `${uploadRoot}${sep}`;
  const targetPath = resolve(uploadRoot, imageKey);
  if (!targetPath.startsWith(uploadPrefix)) {
    throw new AppError(400, 'INVALID_IMAGE_KEY', 'The provided image key is not valid.');
  }

  return targetPath;
}

export async function processAndSaveFoodImage(
  fileBuffer: Buffer,
  uploadDir: string,
): Promise<UploadedFoodImageData> {
  if (fileBuffer.length === 0) {
    throw new AppError(400, 'EMPTY_IMAGE_FILE', 'Uploaded image file is empty.');
  }

  const signature = detectImageSignature(fileBuffer);
  if (!signature) {
    throw new AppError(
      400,
      'UNSUPPORTED_IMAGE_FORMAT',
      'Only valid JPEG, PNG, and WebP images are supported.',
    );
  }

  let outputData: Buffer;
  let outputWidth: number;
  let outputHeight: number;
  let outputSize: number;

  try {
    const pipeline = sharp(fileBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
      animated: false,
    });

    const metadata = await pipeline.metadata();
    if (
      (metadata.format !== 'jpeg' && metadata.format !== 'png' && metadata.format !== 'webp') ||
      typeof metadata.width !== 'number' ||
      typeof metadata.height !== 'number' ||
      metadata.width < 1 ||
      metadata.height < 1 ||
      metadata.width > MAX_IMAGE_DIMENSION ||
      metadata.height > MAX_IMAGE_DIMENSION
    ) {
      throw new AppError(
        400,
        'INVALID_IMAGE_DIMENSIONS',
        'Image dimensions or format are outside allowed bounds.',
      );
    }

    const result = await pipeline
      .rotate()
      .resize({
        width: OUTPUT_MAX_DIMENSION,
        height: OUTPUT_MAX_DIMENSION,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });

    outputData = result.data;
    outputWidth = result.info.width;
    outputHeight = result.info.height;
    outputSize = result.info.size;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      400,
      'INVALID_IMAGE_FILE',
      'The uploaded file could not be decoded as a valid JPEG, PNG, or WebP image.',
    );
  }

  const imageKey = `food-${randomUUID()}.webp`;
  const uploadRoot = resolve(uploadDir);
  const targetPath = resolveSafeUploadFilePath(uploadRoot, imageKey);

  await mkdir(uploadRoot, { recursive: true });
  await writeFile(targetPath, outputData, { flag: 'wx' });

  return {
    imageKey,
    imageUrl: `/api/v1/uploads/foods/${imageKey}`,
    mimeType: 'image/webp',
    sizeBytes: outputSize,
    width: outputWidth,
    height: outputHeight,
  };
}

export interface LoadedFoodImageMeta {
  filePath: string;
  contentType: string;
  etag: string;
  sizeBytes: number;
}

export async function statUploadedFoodImage(
  uploadDir: string,
  imageKey: string,
): Promise<LoadedFoodImageMeta> {
  const filePath = resolveSafeUploadFilePath(uploadDir, imageKey);
  const extension = extname(filePath).toLowerCase();
  const contentType = SERVABLE_CONTENT_TYPES[extension];
  if (!contentType) {
    throw new AppError(404, 'IMAGE_NOT_FOUND', 'Food image not found.');
  }

  let fileStats;
  try {
    fileStats = await lstat(filePath);
  } catch {
    throw new AppError(404, 'IMAGE_NOT_FOUND', 'Food image not found.');
  }

  if (fileStats.isSymbolicLink() || !fileStats.isFile()) {
    throw new AppError(404, 'IMAGE_NOT_FOUND', 'Food image not found.');
  }

  const etag = `"${fileStats.size}-${Math.trunc(fileStats.mtimeMs)}"`;
  return { filePath, contentType, etag, sizeBytes: fileStats.size };
}

export interface LoadedFoodImage {
  buffer: Buffer;
  contentType: string;
  etag: string;
}

export async function readUploadedFoodImage(
  uploadDir: string,
  imageKey: string,
): Promise<LoadedFoodImage> {
  const { filePath, contentType, etag } = await statUploadedFoodImage(uploadDir, imageKey);
  const buffer = await readFile(filePath);
  return { buffer, contentType, etag };
}

export async function removeUploadedFoodImageIfExists(
  uploadDir: string,
  imageKey: string,
): Promise<void> {
  if (!isSafeImageKey(imageKey) || !extname(imageKey)) {
    return;
  }
  try {
    const filePath = resolveSafeUploadFilePath(uploadDir, imageKey);
    await unlink(filePath);
  } catch {
    // Ignore missing files or non-deletable paths
  }
}

export interface OrphanCleanupOptions {
  maxAgeMs?: number;
  nowMs?: number;
  isReferenced?: (imageKey: string) => Promise<boolean>;
}

export interface OrphanCleanupResult {
  deleted: string[];
  skipped: number;
}

export async function cleanupOrphanedFoodImages(
  uploadDir: string,
  options: OrphanCleanupOptions = {},
): Promise<OrphanCleanupResult> {
  const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const nowMs = options.nowMs ?? Date.now();
  const uploadRoot = resolve(uploadDir);

  let entries;
  try {
    entries = await readdir(uploadRoot, { withFileTypes: true });
  } catch {
    return { deleted: [], skipped: 0 };
  }

  const isReferenced =
    options.isReferenced ??
    (async (imageKey: string) => {
      const [inFood, inOrder] = await Promise.all([
        FoodModel.exists({ imageKey }),
        OrderModel.exists({ 'items.imageKey': imageKey }),
      ]);
      return Boolean(inFood || inOrder);
    });

  const deleted: string[] = [];
  let skipped = 0;

  for (const entry of entries) {
    if (!entry.isFile() || !isSafeImageKey(entry.name) || !extname(entry.name)) {
      skipped += 1;
      continue;
    }

    const filePath = resolveSafeUploadFilePath(uploadRoot, entry.name);
    let fileStats;
    try {
      fileStats = await lstat(filePath);
    } catch {
      skipped += 1;
      continue;
    }

    if (fileStats.isSymbolicLink() || !fileStats.isFile()) {
      skipped += 1;
      continue;
    }

    if (nowMs - fileStats.mtimeMs < maxAgeMs) {
      skipped += 1;
      continue;
    }

    const referenced = await isReferenced(entry.name);
    if (referenced) {
      skipped += 1;
      continue;
    }

    try {
      await unlink(filePath);
      deleted.push(entry.name);
    } catch {
      skipped += 1;
    }
  }

  return { deleted, skipped };
}

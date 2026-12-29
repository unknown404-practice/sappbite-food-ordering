import { createReadStream } from 'node:fs';
import type { ApiSuccessResponse, UploadedFoodImageData } from '@sappbite/contracts';
import { Router, type RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { createRequireAuth, requireRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { getRequestId } from '../../middleware/request-id.js';
import type { AuthTokenConfig } from '../auth/tokens.js';
import { processAndSaveFoodImage, statUploadedFoodImage } from './uploads.service.js';

export interface CreateUploadsRouterOptions {
  authConfig: AuthTokenConfig;
  uploadDir: string;
  maxUploadBytes: number;
}

function createMulterImageMiddleware(maxUploadBytes: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxUploadBytes,
      files: 1,
      fields: 2,
      parts: 3,
    },
  }).single('image');

  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      if (!error) {
        next();
        return;
      }

      if (error instanceof MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
          next(
            new AppError(
              413,
              'PAYLOAD_TOO_LARGE',
              `Uploaded image exceeds the maximum size of ${maxUploadBytes} bytes.`,
            ),
          );
          return;
        }
        next(new AppError(400, 'INVALID_UPLOAD_REQUEST', error.message));
        return;
      }

      if (error instanceof AppError) {
        next(error);
        return;
      }

      if (error instanceof Error) {
        next(new AppError(400, 'INVALID_UPLOAD_REQUEST', 'Malformed multipart upload request.'));
        return;
      }

      next(error);
    });
  };
}

function matchesIfNoneMatch(headerValue: string | string[] | undefined, etag: string): boolean {
  if (!headerValue) {
    return false;
  }
  const raw = Array.isArray(headerValue) ? headerValue.join(',') : headerValue;
  if (raw.trim() === '*') {
    return true;
  }
  const normalizedTarget = etag.startsWith('W/') ? etag.slice(2) : etag;
  return raw.split(',').some((candidate) => {
    const trimmed = candidate.trim();
    const normalizedCandidate = trimmed.startsWith('W/') ? trimmed.slice(2) : trimmed;
    return normalizedCandidate === normalizedTarget;
  });
}

export function createUploadsRouter(options: CreateUploadsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authConfig);
  const handleImageUpload = createMulterImageMiddleware(options.maxUploadBytes);
  const uploadLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 60,
    keyPrefix: 'admin:upload-image',
    keyGenerator: (req) => req.auth?.userId ?? req.ip ?? req.socket.remoteAddress ?? 'unknown',
  });

  router.post(
    '/admin/uploads/food-image',
    requireAuth,
    requireRole('admin'),
    uploadLimiter,
    handleImageUpload,
    async (req, res) => {
      if (!req.file) {
        throw new AppError(400, 'IMAGE_REQUIRED', 'Please attach an image file under field "image".');
      }

      const data = await processAndSaveFoodImage(req.file.buffer, options.uploadDir);
      const requestId = getRequestId(res.locals);
      const payload: ApiSuccessResponse<UploadedFoodImageData> = {
        success: true,
        data,
        meta: { requestId },
      };

      res.status(201).json(payload);
    },
  );

  router.get('/uploads/foods/:imageKey', async (req, res, next) => {
    const rawKey = req.params['imageKey'];
    const imageKey = typeof rawKey === 'string' ? rawKey : '';
    const { filePath, contentType, etag, sizeBytes } = await statUploadedFoodImage(
      options.uploadDir,
      imageKey,
    );

    res.setHeader('ETag', etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    if (matchesIfNoneMatch(req.headers['if-none-match'], etag)) {
      res.status(304).end();
      return;
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(sizeBytes));
    res.status(200);

    const stream = createReadStream(filePath);
    stream.on('error', (err) => {
      if (!res.headersSent) {
        next(err);
      } else {
        res.destroy(err);
      }
    });
    stream.pipe(res);
  });

  return router;
}

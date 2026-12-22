import type { Request, RequestHandler } from 'express';
import { AppError } from './error-handler.js';

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  keyGenerator?: (req: Request) => string;
  maxBuckets?: number;
}

export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const buckets = new Map<string, RateLimitBucket>();
  const maxBuckets = options.maxBuckets ?? 10_000;

  function pruneExpired(nowMs: number): void {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAtMs <= nowMs) {
        buckets.delete(key);
      }
    }
  }

  return (req, res, next) => {
    const nowMs = Date.now();
    if (buckets.size >= maxBuckets) {
      pruneExpired(nowMs);
      if (buckets.size >= maxBuckets) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) {
          buckets.delete(oldestKey);
        }
      }
    }

    const clientKey = options.keyGenerator
      ? options.keyGenerator(req)
      : (req.ip ?? req.socket.remoteAddress ?? 'unknown');
    const bucketKey = `${options.keyPrefix}:${clientKey}`;

    const existing = buckets.get(bucketKey);
    let bucket: RateLimitBucket;

    if (!existing || existing.resetAtMs <= nowMs) {
      bucket = { count: 1, resetAtMs: nowMs + options.windowMs };
      buckets.set(bucketKey, bucket);
    } else {
      existing.count += 1;
      bucket = existing;
    }

    const remaining = Math.max(0, options.maxRequests - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAtMs - nowMs) / 1000));

    res.setHeader('RateLimit-Limit', String(options.maxRequests));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (bucket.count > options.maxRequests) {
      res.setHeader('Retry-After', String(resetSeconds));
      next(
        new AppError(
          429,
          'RATE_LIMIT_EXCEEDED',
          'Too many requests. Please wait a moment and try again.',
        ),
      );
      return;
    }

    next();
  };
}

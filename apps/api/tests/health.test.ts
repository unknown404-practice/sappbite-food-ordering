import { Writable } from 'node:stream';
import { apiErrorResponseSchema, healthResponseSchema } from '@sappbite/contracts';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/infrastructure/logger.js';
import { AppError } from '../src/middleware/error-handler.js';
import { getRequestId } from '../src/middleware/request-id.js';

const PROD_TEST_AUTH = {
  accessSecret: 'health-test-access-secret-minimum-32-chars',
  issuer: 'sappbite-api',
  audience: 'sappbite-clients',
  accessTtlSeconds: 900,
  refreshSecret: 'health-test-refresh-secret-minimum-32-chars',
  refreshTtlDays: 7,
};

describe('API health and middleware', () => {
  it('GET / returns a friendly connected status payload with requestId', async () => {
    const app = createApp({ environment: 'test' });
    const response = await request(app).get('/');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.body as {
      success: boolean;
      message: string;
      meta: { requestId: string };
    };
    expect(body.success).toBe(true);
    expect(body.message).toBe('SappBite Backend API is connected successfully.');
    expect(body.meta.requestId).toMatch(/^req_/);
  });

  it('GET /api/v1/health returns a valid health envelope without x-powered-by', async () => {
    const app = createApp({ environment: 'test' });
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['cache-control']).toBe('no-store');

    const parsed = healthResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }

    expect(parsed.data.data.status).toBe('ok');
    expect(parsed.data.data.service).toBe('sappbite-api');
    expect(parsed.data.data.paymentMode).toBe('SIMULATION_ONLY');
    expect(parsed.data.data.timestamp.endsWith('Z')).toBe(true);
    expect(response.headers['x-request-id']).toBe(parsed.data.meta.requestId);
  });

  it('echoes safe inbound x-request-id and replaces unsafe values', async () => {
    const app = createApp({ environment: 'test' });

    const safeResponse = await request(app)
      .get('/api/v1/health')
      .set('x-request-id', 'trace_abc-123.45');
    expect(safeResponse.headers['x-request-id']).toBe('trace_abc-123.45');

    const unsafeResponse = await request(app)
      .get('/api/v1/health')
      .set('x-request-id', 'bad id with spaces/and<script>');
    expect(unsafeResponse.headers['x-request-id']).toMatch(/^req_/);
  });

  it('returns 404 standard error envelope for unknown routes', async () => {
    const app = createApp({ environment: 'test' });
    const response = await request(app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    const parsed = apiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.error.code).toBe('NOT_FOUND');
    expect(response.headers['x-request-id']).toBe(parsed.data.meta.requestId);
  });

  it('returns 400 INVALID_JSON on malformed JSON payload', async () => {
    const app = createApp({ environment: 'test' });
    const response = await request(app)
      .post('/api/v1/health')
      .set('content-type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    const parsed = apiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.error.code).toBe('INVALID_JSON');
  });

  it('returns 413 PAYLOAD_TOO_LARGE on oversized JSON body', async () => {
    const app = createApp({ environment: 'test' });
    const response = await request(app)
      .post('/api/v1/health')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ payload: 'x'.repeat(1_200_000) }));

    expect(response.status).toBe(413);
    const parsed = apiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('returns 415 UNSUPPORTED_MEDIA_TYPE on unsupported content encoding', async () => {
    const app = createApp({ environment: 'test' });
    const response = await request(app)
      .post('/api/v1/health')
      .set('content-type', 'application/json')
      .set('content-encoding', 'unsupported-enc')
      .send('{}');

    expect(response.status).toBe(415);
    const parsed = apiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('formats AppError instances with optional field errors', async () => {
    const app = createApp({
      environment: 'test',
      registerExtraRoutes: (instance) => {
        instance.get('/__test__/app-error', () => {
          throw new AppError(422, 'VALIDATION_ERROR', 'Invalid input.', {
            name: ['Required.'],
          });
        });
      },
    });

    const response = await request(app).get('/__test__/app-error');
    expect(response.status).toBe(422);
    const parsed = apiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.error.code).toBe('VALIDATION_ERROR');
    expect(parsed.data.error.fields).toEqual({ name: ['Required.'] });
  });

  it('returns 400 INVALID_REQUEST_URI for malformed percent-encoding in route params', async () => {
    const app = createApp({
      environment: 'production',
      logger: createLogger('silent'),
      auth: PROD_TEST_AUTH,
      registerExtraRoutes: (instance) => {
        instance.get('/__test__/items/:id', (req, res) => {
          res.json({ id: req.params['id'] });
        });
      },
    });

    const response = await request(app).get('/__test__/items/%E0%A4%A');
    expect(response.status).toBe(400);
    const parsed = apiErrorResponseSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.error.code).toBe('INVALID_REQUEST_URI');
  });

  it('returns 400 BAD_REQUEST on corrupt gzip request body without logging 500', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const app = createApp({
        environment: 'production',
        logger: createLogger('silent'),
        auth: PROD_TEST_AUTH,
      });
      const response = await request(app)
        .post('/api/v1/health')
        .set('content-type', 'application/json')
        .set('content-encoding', 'gzip')
        .send(Buffer.from('not-valid-gzip'));

      expect(response.status).toBe(400);
      expect(errorSpy).not.toHaveBeenCalled();
      const parsed = apiErrorResponseSchema.safeParse(response.body);
      expect(parsed.success).toBe(true);
      if (!parsed.success) {
        return;
      }
      expect(parsed.data.error.code).toBe('BAD_REQUEST');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('does not log unhandled error and destroys socket when request body is aborted', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const res = {
        headersSent: false,
        destroyed: false,
        writableEnded: false,
        locals: {} as Record<string, unknown>,
        getHeader: () => undefined,
        setHeader: vi.fn(),
        destroy: vi.fn(),
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      };
      const { createErrorHandler } = await import('../src/middleware/error-handler.js');
      const handler = createErrorHandler('production');
      handler(
        Object.assign(new Error('request aborted'), { type: 'request.aborted', status: 400 }),
        { destroyed: true, aborted: true } as never,
        res as never,
        vi.fn(),
      );

      expect(errorSpy).not.toHaveBeenCalled();
      expect(res.destroy).toHaveBeenCalledOnce();
      expect(res.status).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('responds 400 BAD_REQUEST instead of hanging when request.aborted fires on an open request', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const app = createApp({
        environment: 'production',
        logger: createLogger('silent'),
        auth: PROD_TEST_AUTH,
        registerExtraRoutes: (instance) => {
          instance.get('/__test__/fake-abort', () => {
            throw Object.assign(new Error('request aborted'), {
              type: 'request.aborted',
              status: 400,
              expose: true,
            });
          });
        },
      });

      const response = await request(app).get('/__test__/fake-abort');
      expect(response.status).toBe(400);
      expect(errorSpy).not.toHaveBeenCalled();
      const parsed = apiErrorResponseSchema.safeParse(response.body);
      expect(parsed.success).toBe(true);
      if (!parsed.success) {
        return;
      }
      expect(parsed.data.error.code).toBe('BAD_REQUEST');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('validates AppError statusCode bounds', () => {
    expect(() => new AppError(200, 'BAD_STATUS', 'Not an error')).toThrow(RangeError);
    expect(() => new AppError(999, 'BAD_STATUS', 'Out of range')).toThrow(RangeError);
    expect(() => new AppError(Number.NaN, 'BAD_STATUS', 'NaN status')).toThrow(RangeError);
  });

  it('persists fallback request ID in res.locals across repeated lookups', () => {
    const locals: Record<string, unknown> = {};
    const first = getRequestId(locals);
    const second = getRequestId(locals);
    expect(first).toMatch(/^req_/);
    expect(second).toBe(first);
  });

  it('handles unexpected errors without leaking stack traces or control chars in production', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const app = createApp({
        environment: 'production',
        logger: createLogger('silent'),
        auth: PROD_TEST_AUTH,
        registerExtraRoutes: (instance) => {
          instance.get('/__test__/boom', async () => {
            await Promise.resolve();
            throw new Error('sensitive\r\n\u009b[31mFAKE\u0085\u2028LINE');
          });
        },
      });

      const response = await request(app).get('/__test__/boom');
      expect(response.status).toBe(500);
      const rawBody = JSON.stringify(response.body);
      expect(rawBody).not.toContain('sensitive');
      expect(rawBody).not.toContain('stack');
      expect(errorSpy).toHaveBeenCalledOnce();
      const logged = String(errorSpy.mock.calls[0]?.[0] ?? '');
      expect(logged).not.toContain('\r');
      expect(logged).not.toContain('\n');
      expect(logged).not.toContain('\u009b');
      expect(logged).not.toContain('\u0085');
      expect(logged).not.toContain('\u2028');

      const parsed = apiErrorResponseSchema.safeParse(response.body);
      expect(parsed.success).toBe(true);
      if (!parsed.success) {
        return;
      }
      expect(parsed.data.error.code).toBe('INTERNAL_SERVER_ERROR');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('requires explicit auth config in non-test environments even under Vitest', () => {
    expect(() => createApp({ environment: 'production' })).toThrow('AuthTokenConfig is required');
    expect(() => createApp({ environment: 'development' })).toThrow('AuthTokenConfig is required');
  });

  it('sets Helmet security headers, enforces CORS allowlist, and returns 503 on /ready when disconnected', async () => {
    const app = createApp({
      environment: 'test',
      allowedOrigins: ['http://localhost:5174', 'http://localhost:5175'],
    });

    const allowed = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5174');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5174');

    const denied = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
    expect(denied.status).toBe(403);
    const deniedParsed = apiErrorResponseSchema.safeParse(denied.body);
    expect(deniedParsed.success).toBe(true);
    if (deniedParsed.success) {
      expect(deniedParsed.data.error.code).toBe('CORS_ORIGIN_DENIED');
    }

    const ready = await request(app).get('/api/v1/ready');
    expect(ready.status).toBe(503);
    const readyParsed = apiErrorResponseSchema.safeParse(ready.body);
    expect(readyParsed.success).toBe(true);
    if (readyParsed.success) {
      expect(readyParsed.data.error.code).toBe('SERVICE_UNAVAILABLE');
    }
  });

  it('redacts customer PII and auth secrets in Pino logger output', () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      },
    });
    const logger = createLogger('info', destination);
    logger.info(
      {
        email: 'customer@example.com',
        phone: '+919876543210',
        deliveryAddress: { addressLine1: '123 Secret Lane' },
        passwordHash: '$argon2id$secret',
        refreshTokenHash: 'abcdef123456',
        data: {
          user: {
            email: 'nested-customer@example.com',
            phone: '+919811112222',
            passwordHash: '$argon2id$nestedsecret',
          },
          session: {
            refreshTokenHash: 'nested-refresh-hash',
          },
        },
      },
      'Audit redaction check',
    );
    const output = chunks.join('');
    expect(output).not.toContain('customer@example.com');
    expect(output).not.toContain('nested-customer@example.com');
    expect(output).not.toContain('+919876543210');
    expect(output).not.toContain('+919811112222');
    expect(output).not.toContain('123 Secret Lane');
    expect(output).not.toContain('$argon2id$secret');
    expect(output).not.toContain('$argon2id$nestedsecret');
    expect(output).not.toContain('abcdef123456');
    expect(output).not.toContain('nested-refresh-hash');
    expect(output).toContain('[REDACTED]');
  });
});

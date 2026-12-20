import { apiErrorResponseSchema, healthResponseSchema } from '@sappbite/contracts';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { AppError } from '../src/middleware/error-handler.js';

describe('API health and middleware', () => {
  it('GET /api/v1/health returns a valid health envelope without x-powered-by', async () => {
    const app = createApp({ environment: 'test' });
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-powered-by']).toBeUndefined();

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

  it('handles unexpected errors without leaking stack traces in production', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const app = createApp({
        environment: 'production',
        registerExtraRoutes: (instance) => {
          instance.get('/__test__/boom', async () => {
            await Promise.resolve();
            throw new Error('sensitive internal detail');
          });
        },
      });

      const response = await request(app).get('/__test__/boom');
      expect(response.status).toBe(500);
      const rawBody = JSON.stringify(response.body);
      expect(rawBody).not.toContain('sensitive internal detail');
      expect(rawBody).not.toContain('stack');
      expect(errorSpy).toHaveBeenCalledOnce();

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
});

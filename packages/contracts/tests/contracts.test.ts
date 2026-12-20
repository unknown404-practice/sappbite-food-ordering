import { describe, expect, it } from 'vitest';
import {
  API_PREFIX,
  PAYMENT_MODE,
  SIMULATION_NOTICE,
  apiErrorResponseSchema,
  apiSuccessSchema,
  healthResponseSchema,
} from '../src/index.js';
import { z } from 'zod';

describe('@sappbite/contracts', () => {
  it('exports expected constants', () => {
    expect(API_PREFIX).toBe('/api/v1');
    expect(PAYMENT_MODE).toBe('SIMULATION_ONLY');
    expect(SIMULATION_NOTICE).toContain('SIMULATION ONLY');
    expect(SIMULATION_NOTICE).toContain('NO MONEY IS MOVED');
  });

  it('validates a compliant health success response', () => {
    const payload = {
      success: true as const,
      data: {
        status: 'ok' as const,
        service: 'sappbite-api' as const,
        version: '0.1.0',
        timestamp: '2026-12-20T06:30:00.000Z',
        uptimeSeconds: 12.34,
        environment: 'test' as const,
        paymentMode: 'SIMULATION_ONLY' as const,
      },
      meta: {
        requestId: 'req_1234',
      },
    };

    const parsed = healthResponseSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
  });

  it.each([
    ['non-UTC offset timestamp', { timestamp: '2026-12-20T12:00:00+05:30' }],
    ['timestamp missing timezone', { timestamp: '2026-12-20T06:30:00' }],
    ['malformed timestamp', { timestamp: 'not-a-timestamp' }],
    ['negative uptime', { uptimeSeconds: -1 }],
    ['unknown payment mode', { paymentMode: 'LIVE_STRIPE' }],
  ])('rejects invalid health payload field: %s', (_label, override) => {
    const payload = {
      success: true,
      data: {
        status: 'ok',
        service: 'sappbite-api',
        version: '0.1.0',
        timestamp: '2026-12-20T06:30:00.000Z',
        uptimeSeconds: 12.34,
        environment: 'test',
        paymentMode: 'SIMULATION_ONLY',
        ...override,
      },
      meta: { requestId: 'req_bad' },
    };

    const parsed = healthResponseSchema.safeParse(payload);
    expect(parsed.success).toBe(false);
  });

  it('validates generic success envelopes', () => {
    const schema = apiSuccessSchema(z.object({ id: z.string() }));
    expect(
      schema.safeParse({ success: true, data: { id: 'abc' }, meta: { requestId: 'req_1' } })
        .success,
    ).toBe(true);
    expect(
      schema.safeParse({ success: false, data: { id: 'abc' }, meta: { requestId: 'req_1' } })
        .success,
    ).toBe(false);
  });

  it('validates standard error envelopes with and without fields', () => {
    expect(
      apiErrorResponseSchema.safeParse({
        success: false,
        error: { code: 'NOT_FOUND', message: 'Route not found.' },
        meta: { requestId: 'req_404' },
      }).success,
    ).toBe(true);

    expect(
      apiErrorResponseSchema.safeParse({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please check the submitted fields.',
          fields: { email: ['Invalid email address.'] },
        },
        meta: { requestId: 'req_400' },
      }).success,
    ).toBe(true);

    expect(
      apiErrorResponseSchema.safeParse({
        success: false,
        error: { code: '', message: 'Missing code.' },
        meta: { requestId: 'req_err' },
      }).success,
    ).toBe(false);
  });
});

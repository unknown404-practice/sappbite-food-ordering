import { PAYMENT_MODE, type HealthResponse } from '@sappbite/contracts';
import { Router } from 'express';
import { getRequestId } from '../middleware/request-id.js';

export const API_VERSION = '0.1.0';

export function createHealthRouter(environment: 'development' | 'test' | 'production'): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const requestId = getRequestId(res.locals);
    const payload: HealthResponse = {
      success: true,
      data: {
        status: 'ok',
        service: 'sappbite-api',
        version: API_VERSION,
        timestamp: new Date().toISOString(),
        uptimeSeconds: Number(process.uptime().toFixed(3)),
        environment,
        paymentMode: PAYMENT_MODE,
      },
      meta: { requestId },
    };

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(payload);
  });

  return router;
}

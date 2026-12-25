import {
  createOrderRequestSchema,
  idempotencyKeySchema,
  orderListQuerySchema,
  type ApiSuccessResponse,
  type OrderDto,
  type OrderListData,
} from '@sappbite/contracts';
import { Router } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { createRequireAuth, requireRole } from '../../middleware/auth.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { getRequestId } from '../../middleware/request-id.js';
import type { AuthTokenConfig } from '../auth/tokens.js';
import { createOrderFromCart, getCustomerOrderById, listCustomerOrders } from './orders.service.js';

export interface CreateOrdersRouterOptions {
  authConfig: AuthTokenConfig;
}

export function createOrdersRouter(options: CreateOrdersRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authConfig);
  const orderCreateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 120,
    keyPrefix: 'orders:create',
    keyGenerator: (req) => req.auth?.userId ?? req.ip ?? req.socket.remoteAddress ?? 'unknown',
  });

  router.use('/orders', requireAuth, requireRole('customer'));

  router.post('/orders', orderCreateLimiter, async (req, res) => {
    const rawIdempotencyKey = req.header('Idempotency-Key');
    const idempotencyKey =
      rawIdempotencyKey !== undefined
        ? parseWithSchema(
            idempotencyKeySchema,
            rawIdempotencyKey,
            'Invalid Idempotency-Key header.',
            'Idempotency-Key',
          )
        : undefined;

    const input = parseWithSchema(
      createOrderRequestSchema,
      req.body,
      'Please check the delivery details and try again.',
    );

    const result = await createOrderFromCart(req.auth!.userId, input, idempotencyKey);
    const payload: ApiSuccessResponse<OrderDto> = {
      success: true,
      data: result.order,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(result.created ? 201 : 200).json(payload);
  });

  router.get('/orders', async (req, res) => {
    const query = parseWithSchema(
      orderListQuerySchema,
      req.query,
      'Invalid order list query parameters.',
      'query',
    );
    const data = await listCustomerOrders(req.auth!.userId, query);
    const payload: ApiSuccessResponse<OrderListData> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  router.get('/orders/:orderId', async (req, res) => {
    const orderId = req.params['orderId'] ?? '';
    const data = await getCustomerOrderById(req.auth!.userId, orderId);
    const payload: ApiSuccessResponse<OrderDto> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  return router;
}

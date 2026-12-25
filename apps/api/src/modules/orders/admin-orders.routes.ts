import {
  adminOrderListQuerySchema,
  updateAdminOrderStatusRequestSchema,
  type ApiSuccessResponse,
  type OrderDto,
  type OrderListData,
} from '@sappbite/contracts';
import { Router } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { createRequireAuth, requireRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import { getRequestId } from '../../middleware/request-id.js';
import type { AuthTokenConfig } from '../auth/tokens.js';
import { getAdminOrderById, listAdminOrders, updateAdminOrderStatus } from './orders.service.js';

export interface CreateAdminOrdersRouterOptions {
  authConfig: AuthTokenConfig;
}

export function createAdminOrdersRouter(options: CreateAdminOrdersRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authConfig);

  router.use('/admin/orders', requireAuth, requireRole('admin'));

  router.get('/admin/orders', async (req, res) => {
    const query = parseWithSchema(
      adminOrderListQuerySchema,
      req.query,
      'Invalid admin order list query parameters.',
      'query',
    );
    const data = await listAdminOrders(query);
    const payload: ApiSuccessResponse<OrderListData> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  router.get('/admin/orders/:orderId', async (req, res) => {
    const orderId = req.params['orderId'] ?? '';
    const data = await getAdminOrderById(orderId);
    const payload: ApiSuccessResponse<OrderDto> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  router.patch('/admin/orders/:orderId/status', async (req, res) => {
    if (!req.auth) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }
    const orderId = req.params['orderId'] ?? '';
    const body = parseWithSchema(
      updateAdminOrderStatusRequestSchema,
      req.body,
      'Invalid order status update payload.',
    );
    const data = await updateAdminOrderStatus(req.auth.userId, orderId, body);
    const payload: ApiSuccessResponse<OrderDto> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  return router;
}

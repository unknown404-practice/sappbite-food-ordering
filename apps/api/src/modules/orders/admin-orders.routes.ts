import {
  adminOrderListQuerySchema,
  type ApiSuccessResponse,
  type OrderDto,
  type OrderListData,
} from '@sappbite/contracts';
import { Router } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { createRequireAuth, requireRole } from '../../middleware/auth.js';
import { getRequestId } from '../../middleware/request-id.js';
import type { AuthTokenConfig } from '../auth/tokens.js';
import { getAdminOrderById, listAdminOrders } from './orders.service.js';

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

  return router;
}

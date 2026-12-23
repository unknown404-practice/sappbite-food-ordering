import {
  adminFoodListQuerySchema,
  createFoodRequestSchema,
  updateFoodAvailabilityRequestSchema,
  updateFoodRequestSchema,
  type AdminDashboardSummary,
  type ApiSuccessResponse,
  type DeleteFoodData,
  type FoodDto,
  type FoodListData,
} from '@sappbite/contracts';
import { Router, type Request } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { createRequireAuth, requireRole } from '../../middleware/auth.js';
import { getRequestId } from '../../middleware/request-id.js';
import type { AuthTokenConfig } from '../auth/tokens.js';
import {
  createAdminFood,
  deleteOrArchiveAdminFood,
  getAdminDashboardSummary,
  listAdminFoods,
  updateAdminFood,
  updateAdminFoodAvailability,
} from './admin-foods.service.js';

function getRouteParam(req: Request, key: string): string {
  const value = req.params[key];
  return typeof value === 'string' ? value : '';
}

export interface CreateAdminFoodsRouterOptions {
  authConfig: AuthTokenConfig;
  uploadDir?: string;
}

export function createAdminFoodsRouter(options: CreateAdminFoodsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authConfig);
  const requireAdmin = requireRole('admin');

  router.get('/admin/dashboard', requireAuth, requireAdmin, async (_req, res) => {
    const data = await getAdminDashboardSummary();
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<AdminDashboardSummary> = {
      success: true,
      data,
      meta: { requestId },
    };
    res.status(200).json(payload);
  });

  router.get('/admin/foods', requireAuth, requireAdmin, async (req, res) => {
    const query = parseWithSchema(
      adminFoodListQuerySchema,
      req.query,
      'Please check the admin food query parameters.',
      'query',
    );

    const data = await listAdminFoods(query);
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<FoodListData> = {
      success: true,
      data,
      meta: { requestId },
    };
    res.status(200).json(payload);
  });

  router.post('/admin/foods', requireAuth, requireAdmin, async (req, res) => {
    const body = parseWithSchema(
      createFoodRequestSchema,
      req.body,
      'Please check the food item fields.',
    );

    const data = await createAdminFood(body);
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<FoodDto> = {
      success: true,
      data,
      meta: { requestId },
    };
    res.status(201).json(payload);
  });

  router.patch('/admin/foods/:id', requireAuth, requireAdmin, async (req, res) => {
    const foodId = getRouteParam(req, 'id');
    const body = parseWithSchema(
      updateFoodRequestSchema,
      req.body,
      'Please check the food update fields.',
    );

    const data = await updateAdminFood(foodId, body, options.uploadDir);
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<FoodDto> = {
      success: true,
      data,
      meta: { requestId },
    };
    res.status(200).json(payload);
  });

  router.patch('/admin/foods/:id/availability', requireAuth, requireAdmin, async (req, res) => {
    const foodId = getRouteParam(req, 'id');
    const body = parseWithSchema(
      updateFoodAvailabilityRequestSchema,
      req.body,
      'Please provide a valid isAvailable boolean.',
    );

    const data = await updateAdminFoodAvailability(foodId, body.isAvailable);
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<FoodDto> = {
      success: true,
      data,
      meta: { requestId },
    };
    res.status(200).json(payload);
  });

  router.delete('/admin/foods/:id', requireAuth, requireAdmin, async (req, res) => {
    const foodId = getRouteParam(req, 'id');
    const data = await deleteOrArchiveAdminFood(foodId, options.uploadDir);
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<DeleteFoodData> = {
      success: true,
      data,
      meta: { requestId },
    };
    res.status(200).json(payload);
  });

  return router;
}

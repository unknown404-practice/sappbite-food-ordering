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
import { createRequireAuth, requireRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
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

function formatZodFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
  fallbackKey = 'body',
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : fallbackKey;
    const existing = fields[key];
    if (existing) {
      existing.push(issue.message);
    } else {
      fields[key] = [issue.message];
    }
  }
  return fields;
}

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
    const parsed = adminFoodListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Please check the admin food query parameters.',
        formatZodFieldErrors(parsed.error.issues, 'query'),
      );
    }

    const data = await listAdminFoods(parsed.data);
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<FoodListData> = {
      success: true,
      data,
      meta: { requestId },
    };
    res.status(200).json(payload);
  });

  router.post('/admin/foods', requireAuth, requireAdmin, async (req, res) => {
    const parsed = createFoodRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Please check the food item fields.',
        formatZodFieldErrors(parsed.error.issues),
      );
    }

    const data = await createAdminFood(parsed.data);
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
    const parsed = updateFoodRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Please check the food update fields.',
        formatZodFieldErrors(parsed.error.issues),
      );
    }

    const data = await updateAdminFood(foodId, parsed.data, options.uploadDir);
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
    const parsed = updateFoodAvailabilityRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Please provide a valid isAvailable boolean.',
        formatZodFieldErrors(parsed.error.issues),
      );
    }

    const data = await updateAdminFoodAvailability(foodId, parsed.data.isAvailable);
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

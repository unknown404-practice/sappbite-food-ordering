import {
  foodListQuerySchema,
  type ApiSuccessResponse,
  type FoodDto,
  type FoodListData,
} from '@sappbite/contracts';
import { Router } from 'express';
import { AppError } from '../../middleware/error-handler.js';
import { getRequestId } from '../../middleware/request-id.js';
import { getPublicFoodById, listPublicFoods } from './foods.service.js';

function formatZodFieldErrors(issues: readonly { path: PropertyKey[]; message: string }[]) {
  const fields: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : 'query';
    const existing = fields[key];
    if (existing) {
      existing.push(issue.message);
    } else {
      fields[key] = [issue.message];
    }
  }
  return fields;
}

export function createFoodsRouter(): Router {
  const router = Router();

  router.get('/foods', async (req, res) => {
    const parsed = foodListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Please check the food query parameters.',
        formatZodFieldErrors(parsed.error.issues),
      );
    }

    const data = await listPublicFoods(parsed.data);
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<FoodListData> = {
      success: true,
      data,
      meta: { requestId },
    };

    res.status(200).json(payload);
  });

  router.get('/foods/:id', async (req, res) => {
    const foodId = req.params['id'] ?? '';
    const data = await getPublicFoodById(foodId);
    const requestId = getRequestId(res.locals);
    const payload: ApiSuccessResponse<FoodDto> = {
      success: true,
      data,
      meta: { requestId },
    };

    res.status(200).json(payload);
  });

  return router;
}

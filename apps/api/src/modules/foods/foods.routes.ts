import {
  foodListQuerySchema,
  type ApiSuccessResponse,
  type FoodDto,
  type FoodListData,
} from '@sappbite/contracts';
import { Router } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { getRequestId } from '../../middleware/request-id.js';
import { getPublicFoodById, listPublicFoods } from './foods.service.js';

export function createFoodsRouter(): Router {
  const router = Router();

  router.get('/foods', async (req, res) => {
    const query = parseWithSchema(
      foodListQuerySchema,
      req.query,
      'Please check the food query parameters.',
      'query',
    );

    const data = await listPublicFoods(query);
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

import type { FoodDto, FoodListData, FoodListQuery } from '@sappbite/contracts';
import { Types } from 'mongoose';
import { AppError } from '../../middleware/error-handler.js';
import { FoodModel, toFoodDto } from '../../models/food.model.js';

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listPublicFoods(query: FoodListQuery): Promise<FoodListData> {
  const filter: Record<string, unknown> = {
    isActive: true,
  };

  if (query.category !== undefined) {
    filter['category'] = query.category;
  }

  if (query.available !== undefined) {
    filter['isAvailable'] = query.available === 'true';
  }

  if (query.search !== undefined) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter['$or'] = [{ name: pattern }, { description: pattern }];
  }

  const skip = (query.page - 1) * query.pageSize;

  const [docs, totalItems] = await Promise.all([
    FoodModel.find(filter)
      .sort({ category: 1, name: 1, _id: 1 })
      .skip(skip)
      .limit(query.pageSize)
      .lean()
      .exec(),
    FoodModel.countDocuments(filter).exec(),
  ]);

  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);

  return {
    items: docs.map(toFoodDto),
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1 && totalPages > 0,
    },
  };
}

export async function getPublicFoodById(id: string): Promise<FoodDto> {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'INVALID_FOOD_ID', 'The provided food ID is not valid.');
  }

  const food = await FoodModel.findOne({ _id: id, isActive: true }).lean().exec();
  if (!food) {
    throw new AppError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  }

  return toFoodDto(food);
}

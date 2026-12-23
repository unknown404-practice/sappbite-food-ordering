import {
  foodSlugSchema,
  PAYMENT_MODE,
  slugifyFoodName,
  type AdminDashboardSummary,
  type AdminFoodListQuery,
  type CreateFoodRequest,
  type DeleteFoodData,
  type FoodDto,
  type FoodListData,
  type UpdateFoodRequest,
} from '@sappbite/contracts';
import { Types } from 'mongoose';
import { escapeRegex } from '../../lib/validation.js';
import { AppError } from '../../middleware/error-handler.js';
import { toFoodDto } from '../../models/food.model.js';
import { FoodModel, OrderModel, UserModel } from '../../models/index.js';
import { removeUploadedFoodImageIfExists } from '../uploads/uploads.service.js';

function isMongoDuplicateKeyError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  return (error as { code?: unknown }).code === 11000;
}

async function cleanupOrphanedImage(
  uploadDir: string | undefined,
  imageKey: string,
  excludeFoodId?: Types.ObjectId,
): Promise<void> {
  if (!uploadDir) {
    return;
  }

  const [usedInOrders, usedInOtherFoods] = await Promise.all([
    OrderModel.exists({ 'items.imageKey': imageKey }).exec(),
    FoodModel.exists({
      imageKey,
      ...(excludeFoodId ? { _id: { $ne: excludeFoodId } } : {}),
    }).exec(),
  ]);

  if (!usedInOrders && !usedInOtherFoods) {
    await removeUploadedFoodImageIfExists(uploadDir, imageKey);
  }
}

export async function listAdminFoods(query: AdminFoodListQuery): Promise<FoodListData> {
  const filter: Record<string, unknown> = {};

  if (query.active === 'true') {
    filter['isActive'] = true;
  } else if (query.active === 'false') {
    filter['isActive'] = false;
  }

  if (query.category !== undefined) {
    filter['category'] = query.category;
  }

  if (query.available !== undefined) {
    filter['isAvailable'] = query.available === 'true';
  }

  if (query.search !== undefined) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter['$or'] = [{ name: pattern }, { description: pattern }, { slug: pattern }];
  }

  const skip = (query.page - 1) * query.pageSize;

  const [docs, totalItems] = await Promise.all([
    FoodModel.find(filter)
      .sort({ isActive: -1, createdAt: -1, _id: -1 })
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

export async function createAdminFood(input: CreateFoodRequest): Promise<FoodDto> {
  const candidateSlug = input.slug ?? slugifyFoodName(input.name);
  const parsedSlug = foodSlugSchema.safeParse(candidateSlug);
  if (!parsedSlug.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Please provide a valid food name or slug.', {
      slug: [parsedSlug.error.issues[0]?.message ?? 'Invalid slug.'],
    });
  }

  try {
    const created = await FoodModel.create({
      name: input.name,
      slug: parsedSlug.data,
      description: input.description,
      pricePaise: input.pricePaise,
      category: input.category,
      imageKey: input.imageKey,
      isAvailable: input.isAvailable,
      isActive: true,
    });

    return toFoodDto(created);
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      throw new AppError(409, 'FOOD_SLUG_CONFLICT', 'A food item with this slug already exists.', {
        slug: ['This slug is already in use.'],
      });
    }
    throw error;
  }
}

export async function updateAdminFood(
  id: string,
  input: UpdateFoodRequest,
  uploadDir?: string,
): Promise<FoodDto> {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'INVALID_FOOD_ID', 'The provided food ID is not valid.');
  }

  const food = await FoodModel.findById(id).exec();
  if (!food) {
    throw new AppError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  }

  const nextActive = input.isActive ?? food.isActive;
  const nextAvailable =
    input.isAvailable !== undefined
      ? input.isAvailable
      : input.isActive === false
        ? false
        : food.isAvailable;

  if (!nextActive && nextAvailable) {
    throw new AppError(
      409,
      'FOOD_ARCHIVED',
      'An archived food item cannot be marked available. Restore it first.',
    );
  }

  const previousImageKey = food.imageKey;

  if (input.name !== undefined) {
    food.name = input.name;
  }
  if (input.slug !== undefined) {
    food.slug = input.slug;
  }
  if (input.description !== undefined) {
    food.description = input.description;
  }
  if (input.pricePaise !== undefined) {
    food.pricePaise = input.pricePaise;
  }
  if (input.category !== undefined) {
    food.category = input.category;
  }
  if (input.imageKey !== undefined) {
    food.imageKey = input.imageKey;
  }
  food.isActive = nextActive;
  food.isAvailable = nextAvailable;

  try {
    await food.save();
  } catch (error) {
    if (isMongoDuplicateKeyError(error)) {
      throw new AppError(409, 'FOOD_SLUG_CONFLICT', 'A food item with this slug already exists.', {
        slug: ['This slug is already in use.'],
      });
    }
    throw error;
  }

  if (input.imageKey !== undefined && input.imageKey !== previousImageKey) {
    await cleanupOrphanedImage(uploadDir, previousImageKey, food._id);
  }

  return toFoodDto(food);
}

export async function updateAdminFoodAvailability(
  id: string,
  isAvailable: boolean,
): Promise<FoodDto> {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'INVALID_FOOD_ID', 'The provided food ID is not valid.');
  }

  const food = await FoodModel.findById(id).exec();
  if (!food) {
    throw new AppError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  }

  if (!food.isActive && isAvailable) {
    throw new AppError(
      409,
      'FOOD_ARCHIVED',
      'Cannot mark an archived food item as available. Restore it first.',
    );
  }

  food.isAvailable = isAvailable;
  await food.save();
  return toFoodDto(food);
}

export async function deleteOrArchiveAdminFood(
  id: string,
  uploadDir?: string,
): Promise<DeleteFoodData> {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'INVALID_FOOD_ID', 'The provided food ID is not valid.');
  }

  const food = await FoodModel.findById(id).exec();
  if (!food) {
    throw new AppError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  }

  const referencedByOrder = await OrderModel.exists({ 'items.foodId': food._id }).exec();
  if (referencedByOrder) {
    const archived = await FoodModel.findOneAndUpdate(
      { _id: food._id },
      { $set: { isActive: false, isAvailable: false } },
      { returnDocument: 'after' },
    ).exec();
    if (!archived) {
      throw new AppError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
    }
    return {
      action: 'archived',
      food: toFoodDto(archived),
    };
  }

  const deleted = await FoodModel.findOneAndDelete({ _id: food._id }).exec();
  if (!deleted) {
    throw new AppError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  }
  const dto = toFoodDto(deleted);
  await cleanupOrphanedImage(uploadDir, deleted.imageKey);

  return {
    action: 'deleted',
    food: dto,
  };
}

interface FoodStatsFacetResult {
  counts: Array<{
    totalFoods: number;
    availableFoods: number;
    unavailableFoods: number;
    archivedFoods: number;
  }>;
  categories: Array<{ _id: string }>;
}

interface OrderStatsFacetResult {
  summary: Array<{
    totalOrders: number;
    pendingOrders: number;
    totalSimulatedRevenuePaise: number;
  }>;
}

export async function getAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  const [foodStats, orderStats, totalCustomers] = await Promise.all([
    FoodModel.aggregate<FoodStatsFacetResult>([
      {
        $facet: {
          counts: [
            {
              $group: {
                _id: null,
                totalFoods: { $sum: { $cond: ['$isActive', 1, 0] } },
                availableFoods: {
                  $sum: {
                    $cond: [{ $and: ['$isActive', '$isAvailable'] }, 1, 0],
                  },
                },
                unavailableFoods: {
                  $sum: {
                    $cond: [{ $and: ['$isActive', { $not: '$isAvailable' }] }, 1, 0],
                  },
                },
                archivedFoods: { $sum: { $cond: ['$isActive', 0, 1] } },
              },
            },
          ],
          categories: [{ $match: { isActive: true } }, { $group: { _id: '$category' } }],
        },
      },
    ]).exec(),
    OrderModel.aggregate<OrderStatsFacetResult>([
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalOrders: { $sum: 1 },
                pendingOrders: {
                  $sum: {
                    $cond: [
                      {
                        $in: [
                          '$orderStatus',
                          [
                            'PENDING_PAYMENT',
                            'CONFIRMED',
                            'PREPARING',
                            'READY',
                            'OUT_FOR_DELIVERY',
                          ],
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
                totalSimulatedRevenuePaise: {
                  $sum: {
                    $cond: [
                      { $eq: ['$paymentStatus', 'SIMULATED_SUCCEEDED'] },
                      '$pricing.totalPaise',
                      0,
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    ]).exec(),
    UserModel.countDocuments({ role: 'customer', isActive: true }).exec(),
  ]);

  const counts = foodStats[0]?.counts[0];
  const categories = foodStats[0]?.categories ?? [];
  const orders = orderStats[0]?.summary[0];

  return {
    totalFoods: counts?.totalFoods ?? 0,
    availableFoods: counts?.availableFoods ?? 0,
    unavailableFoods: counts?.unavailableFoods ?? 0,
    archivedFoods: counts?.archivedFoods ?? 0,
    categoryCount: categories.length,
    totalOrders: orders?.totalOrders ?? 0,
    pendingOrders: orders?.pendingOrders ?? 0,
    totalSimulatedRevenuePaise: orders?.totalSimulatedRevenuePaise ?? 0,
    totalCustomers,
    paymentMode: PAYMENT_MODE,
  };
}

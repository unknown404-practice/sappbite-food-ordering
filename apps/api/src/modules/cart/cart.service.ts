import {
  CART_MAX_DISTINCT_ITEMS,
  CART_MAX_ITEM_QUANTITY,
  DEFAULT_PRICING_POLICY,
  type AddCartItemRequest,
  type CartDto,
  type CartItemDto,
  type CartNotice,
  type CartPricing,
  type UpdateCartItemRequest,
} from '@sappbite/contracts';
import { Types } from 'mongoose';
import { AppError } from '../../middleware/error-handler.js';
import { CartModel, type CartItemDocument, type HydratedCart } from '../../models/cart.model.js';
import { FoodModel, type FoodDtoSource } from '../../models/food.model.js';

export function calculateCartPricing(subtotalPaise: number): CartPricing {
  if (subtotalPaise <= 0) {
    return {
      subtotalPaise: 0,
      deliveryFeePaise: 0,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 0,
      currency: DEFAULT_PRICING_POLICY.currency,
    };
  }

  const deliveryFeePaise = DEFAULT_PRICING_POLICY.deliveryFeePaise;
  const taxPaise = Math.round((subtotalPaise * DEFAULT_PRICING_POLICY.taxRateBps) / 10_000);
  const discountPaise = 0;
  const totalPaise = subtotalPaise + deliveryFeePaise + taxPaise - discountPaise;

  return {
    subtotalPaise,
    deliveryFeePaise,
    taxPaise,
    discountPaise,
    totalPaise,
    currency: DEFAULT_PRICING_POLICY.currency,
  };
}

const MAX_CONCURRENCY_RETRIES = 5;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function isVersionError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'VersionError'
  );
}

async function withCartConcurrencyRetry<T>(operation: () => Promise<T>): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      attempt += 1;
      if (
        (isDuplicateKeyError(error) || isVersionError(error)) &&
        attempt < MAX_CONCURRENCY_RETRIES
      ) {
        continue;
      }
      throw error;
    }
  }
}

async function normalizeAndBuildCartDto(cart: HydratedCart | null): Promise<CartDto> {
  if (!cart || cart.items.length === 0) {
    return {
      items: [],
      itemCount: 0,
      distinctItemCount: 0,
      hasUnavailableItems: false,
      notices: [],
      pricing: calculateCartPricing(0),
      pricingPolicy: { ...DEFAULT_PRICING_POLICY },
      updatedAt: cart ? cart.updatedAt.toISOString() : null,
    };
  }

  // Deduplicate any repeated foodId entries defensively
  const mergedByFoodId = new Map<string, CartItemDocument>();
  let needsPersistence = false;

  for (const item of cart.items) {
    const key = item.foodId.toString();
    const existing = mergedByFoodId.get(key);
    if (existing) {
      existing.quantity = Math.min(CART_MAX_ITEM_QUANTITY, existing.quantity + item.quantity);
      needsPersistence = true;
    } else {
      mergedByFoodId.set(key, {
        foodId: item.foodId,
        quantity: item.quantity,
      });
    }
  }

  const foodIds = Array.from(mergedByFoodId.values()).map((entry) => entry.foodId);
  const activeFoods = await FoodModel.find({
    _id: { $in: foodIds },
    isActive: true,
  })
    .lean()
    .exec();

  const foodMap = new Map<string, FoodDtoSource>();
  for (const food of activeFoods) {
    foodMap.set(food._id.toString(), food);
  }

  const normalizedItems: CartItemDto[] = [];
  const retainedDocs: CartItemDocument[] = [];
  const notices: CartNotice[] = [];
  let itemCount = 0;
  let availableSubtotalPaise = 0;
  let hasUnavailableItems = false;

  for (const [foodId, item] of mergedByFoodId.entries()) {
    const food = foodMap.get(foodId);
    if (!food) {
      needsPersistence = true;
      notices.push({
        code: 'FOOD_REMOVED',
        foodId,
        message: 'An unavailable or discontinued dish was removed from your cart.',
      });
      continue;
    }

    retainedDocs.push(item);

    const lineTotalPaise = food.pricePaise * item.quantity;
    if (!food.isAvailable) {
      hasUnavailableItems = true;
      notices.push({
        code: 'FOOD_UNAVAILABLE',
        foodId,
        message: `${food.name} is currently unavailable.`,
      });
    } else {
      availableSubtotalPaise += lineTotalPaise;
    }

    itemCount += item.quantity;
    normalizedItems.push({
      foodId,
      name: food.name,
      slug: food.slug,
      category: food.category,
      imageKey: food.imageKey,
      unitPricePaise: food.pricePaise,
      quantity: item.quantity,
      lineTotalPaise,
      isAvailable: food.isAvailable,
    });
  }

  let updatedAt = cart.updatedAt;
  if (needsPersistence) {
    cart.items = retainedDocs;
    const saved = await cart.save();
    updatedAt = saved.updatedAt;
  }

  return {
    items: normalizedItems,
    itemCount,
    distinctItemCount: normalizedItems.length,
    hasUnavailableItems,
    notices,
    pricing: calculateCartPricing(availableSubtotalPaise),
    pricingPolicy: { ...DEFAULT_PRICING_POLICY },
    updatedAt: updatedAt.toISOString(),
  };
}

async function normalizeSavedCartWithRetry(
  userObjectId: Types.ObjectId,
  initialCart: HydratedCart,
): Promise<CartDto> {
  let candidate: HydratedCart | null = initialCart;
  return withCartConcurrencyRetry(async () => {
    const target = candidate ?? (await CartModel.findOne({ userId: userObjectId }).exec());
    candidate = null;
    return normalizeAndBuildCartDto(target);
  });
}

export async function getCustomerCart(userId: string): Promise<CartDto> {
  return withCartConcurrencyRetry(async () => {
    const cart = await CartModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    return normalizeAndBuildCartDto(cart);
  });
}

export async function addCartItem(userId: string, input: AddCartItemRequest): Promise<CartDto> {
  const food = await FoodModel.findOne({
    _id: new Types.ObjectId(input.foodId),
    isActive: true,
  })
    .lean()
    .exec();

  if (!food) {
    throw new AppError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  }

  if (!food.isAvailable) {
    throw new AppError(
      409,
      'FOOD_UNAVAILABLE',
      `${food.name} is currently unavailable and cannot be added to your cart.`,
    );
  }

  const userObjectId = new Types.ObjectId(userId);
  const foodObjectId = food._id;

  const attemptUpsert = async (): Promise<HydratedCart> => {
    let cart = await CartModel.findOne({ userId: userObjectId }).exec();
    if (!cart) {
      cart = new CartModel({
        userId: userObjectId,
        items: [{ foodId: foodObjectId, quantity: input.quantity }],
      });
      return cart.save();
    }

    const existing = cart.items.find((item) => item.foodId.toString() === input.foodId);
    if (existing) {
      const nextQuantity = existing.quantity + input.quantity;
      if (nextQuantity > CART_MAX_ITEM_QUANTITY) {
        throw new AppError(
          400,
          'CART_QUANTITY_LIMIT_EXCEEDED',
          `You can order at most ${CART_MAX_ITEM_QUANTITY} of the same item.`,
        );
      }
      existing.quantity = nextQuantity;
      return cart.save();
    }

    // Prune deleted/inactive items before checking distinct item limit
    const activeIds = await FoodModel.find({
      _id: { $in: cart.items.map((item) => item.foodId) },
      isActive: true,
    })
      .select('_id')
      .lean()
      .exec();
    const activeSet = new Set(activeIds.map((doc) => doc._id.toString()));
    cart.items = cart.items.filter((item) => activeSet.has(item.foodId.toString()));

    if (cart.items.length >= CART_MAX_DISTINCT_ITEMS) {
      throw new AppError(
        400,
        'CART_ITEM_LIMIT_EXCEEDED',
        `Your cart cannot contain more than ${CART_MAX_DISTINCT_ITEMS} distinct items.`,
      );
    }

    cart.items.push({ foodId: foodObjectId, quantity: input.quantity });
    return cart.save();
  };

  const saved = await withCartConcurrencyRetry(attemptUpsert);
  return normalizeSavedCartWithRetry(userObjectId, saved);
}

export async function updateCartItemQuantity(
  userId: string,
  foodId: string,
  input: UpdateCartItemRequest,
): Promise<CartDto> {
  if (!Types.ObjectId.isValid(foodId)) {
    throw new AppError(400, 'INVALID_FOOD_ID', 'The provided food ID is not valid.');
  }

  const userObjectId = new Types.ObjectId(userId);
  const foodObjectId = new Types.ObjectId(foodId);

  const food = await FoodModel.findOne({ _id: foodObjectId, isActive: true }).lean().exec();
  if (!food) {
    await CartModel.updateOne(
      { userId: userObjectId, 'items.foodId': foodObjectId },
      { $pull: { items: { foodId: foodObjectId } }, $inc: { __v: 1 } },
    ).exec();
    throw new AppError(404, 'FOOD_NOT_FOUND', 'Food item not found.');
  }

  if (!food.isAvailable) {
    throw new AppError(
      409,
      'FOOD_UNAVAILABLE',
      `${food.name} is currently unavailable and cannot be updated.`,
    );
  }

  const saved = await withCartConcurrencyRetry(async () => {
    const cart = await CartModel.findOne({ userId: userObjectId }).exec();
    if (!cart) {
      throw new AppError(404, 'CART_ITEM_NOT_FOUND', 'Item is not in your cart.');
    }

    const existing = cart.items.find((item) => item.foodId.toString() === foodId);
    if (!existing) {
      throw new AppError(404, 'CART_ITEM_NOT_FOUND', 'Item is not in your cart.');
    }

    existing.quantity = input.quantity;
    return cart.save();
  });

  return normalizeSavedCartWithRetry(userObjectId, saved);
}

export async function removeCartItem(userId: string, foodId: string): Promise<CartDto> {
  if (!Types.ObjectId.isValid(foodId)) {
    throw new AppError(400, 'INVALID_FOOD_ID', 'The provided food ID is not valid.');
  }

  return withCartConcurrencyRetry(async () => {
    const updated = await CartModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $pull: { items: { foodId: new Types.ObjectId(foodId) } }, $inc: { __v: 1 } },
      { returnDocument: 'after' },
    ).exec();

    return normalizeAndBuildCartDto(updated);
  });
}

export async function clearCustomerCart(userId: string): Promise<CartDto> {
  return withCartConcurrencyRetry(async () => {
    const updated = await CartModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      { $set: { items: [] }, $inc: { __v: 1 } },
      { returnDocument: 'after' },
    ).exec();

    return normalizeAndBuildCartDto(updated);
  });
}

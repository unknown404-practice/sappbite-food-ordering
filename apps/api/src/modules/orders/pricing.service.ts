import {
  DEFAULT_PRICING_POLICY,
  ORDER_MAX_DISTINCT_ITEMS,
  ORDER_MAX_ITEM_QUANTITY,
  type CartPricing,
} from '@sappbite/contracts';
import type { Types } from 'mongoose';
import { AppError } from '../../middleware/error-handler.js';
import { FoodModel, type FoodDtoSource } from '../../models/food.model.js';
import type { OrderItemSnapshot, OrderPricingSnapshot } from '../../models/order.model.js';

export interface OrderPricingLineInput {
  foodId: Types.ObjectId;
  quantity: number;
}

export interface CalculatedOrderPricing {
  items: OrderItemSnapshot[];
  pricing: OrderPricingSnapshot;
  currency: 'INR';
}

export function calculateCartPricing(subtotalPaise: number): CartPricing {
  if (!Number.isSafeInteger(subtotalPaise) || subtotalPaise < 0) {
    throw new AppError(
      400,
      'INVALID_PRICING_SUBTOTAL',
      'Subtotal must be a non-negative integer in paise.',
    );
  }

  if (subtotalPaise === 0) {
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

  if (!Number.isSafeInteger(totalPaise) || totalPaise < 0) {
    throw new AppError(
      400,
      'INVALID_PRICING_SUBTOTAL',
      'Calculated order total exceeds safe integer bounds.',
    );
  }

  return {
    subtotalPaise,
    deliveryFeePaise,
    taxPaise,
    discountPaise,
    totalPaise,
    currency: DEFAULT_PRICING_POLICY.currency,
  };
}

export async function calculateAuthoritativeOrderPricing(
  cartItems: readonly OrderPricingLineInput[],
): Promise<CalculatedOrderPricing> {
  if (cartItems.length === 0) {
    throw new AppError(400, 'CART_EMPTY', 'Your cart is empty. Add items before placing an order.');
  }

  if (cartItems.length > ORDER_MAX_DISTINCT_ITEMS) {
    throw new AppError(
      400,
      'ORDER_ITEM_LIMIT_EXCEEDED',
      `An order cannot contain more than ${ORDER_MAX_DISTINCT_ITEMS} distinct items.`,
    );
  }

  // Merge any duplicate foodIds defensively and validate quantities
  const mergedQuantities = new Map<string, { foodId: Types.ObjectId; quantity: number }>();
  for (const entry of cartItems) {
    if (
      !Number.isInteger(entry.quantity) ||
      entry.quantity < 1 ||
      entry.quantity > ORDER_MAX_ITEM_QUANTITY
    ) {
      throw new AppError(
        400,
        'INVALID_ORDER_QUANTITY',
        `Item quantity must be between 1 and ${ORDER_MAX_ITEM_QUANTITY}.`,
      );
    }

    const key = entry.foodId.toString();
    const existing = mergedQuantities.get(key);
    if (existing) {
      const combined = existing.quantity + entry.quantity;
      if (combined > ORDER_MAX_ITEM_QUANTITY) {
        throw new AppError(
          400,
          'ORDER_QUANTITY_LIMIT_EXCEEDED',
          `You can order at most ${ORDER_MAX_ITEM_QUANTITY} of the same item.`,
        );
      }
      existing.quantity = combined;
    } else {
      mergedQuantities.set(key, { foodId: entry.foodId, quantity: entry.quantity });
    }
  }

  const foodIds = Array.from(mergedQuantities.values()).map((entry) => entry.foodId);
  const foods = await FoodModel.find({ _id: { $in: foodIds } })
    .lean()
    .exec();

  const foodById = new Map<string, FoodDtoSource>();
  for (const food of foods) {
    foodById.set(food._id.toString(), food);
  }

  const items: OrderItemSnapshot[] = [];
  let subtotalPaise = 0;

  for (const [foodId, entry] of mergedQuantities.entries()) {
    const food = foodById.get(foodId);
    if (!food || !food.isActive) {
      throw new AppError(
        409,
        'STALE_CART_ITEM',
        'One or more items in your cart are no longer available on the menu. Please review your cart.',
      );
    }

    if (!food.isAvailable) {
      throw new AppError(
        409,
        'FOOD_UNAVAILABLE',
        `${food.name} is currently unavailable. Remove it from your cart before placing an order.`,
      );
    }

    if (!Number.isSafeInteger(food.pricePaise) || food.pricePaise <= 0) {
      throw new AppError(500, 'INVALID_FOOD_PRICE', 'Food item has an invalid server price.');
    }

    const lineTotalPaise = food.pricePaise * entry.quantity;
    if (!Number.isSafeInteger(lineTotalPaise) || lineTotalPaise <= 0) {
      throw new AppError(500, 'INVALID_FOOD_PRICE', 'Food item has an invalid server price.');
    }
    subtotalPaise += lineTotalPaise;
    if (!Number.isSafeInteger(subtotalPaise)) {
      throw new AppError(
        400,
        'INVALID_PRICING_SUBTOTAL',
        'Order subtotal exceeds safe integer bounds.',
      );
    }

    items.push({
      foodId: food._id,
      name: food.name,
      imageKey: food.imageKey,
      unitPricePaise: food.pricePaise,
      quantity: entry.quantity,
      lineTotalPaise,
    });
  }

  const calculated = calculateCartPricing(subtotalPaise);

  return {
    items,
    pricing: {
      subtotalPaise: calculated.subtotalPaise,
      deliveryFeePaise: calculated.deliveryFeePaise,
      taxPaise: calculated.taxPaise,
      discountPaise: calculated.discountPaise,
      totalPaise: calculated.totalPaise,
    },
    currency: calculated.currency,
  };
}

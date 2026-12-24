import { DEFAULT_PRICING_POLICY, ORDER_MAX_ITEM_QUANTITY } from '@sappbite/contracts';
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { AppError } from '../src/middleware/error-handler.js';
import {
  calculateAuthoritativeOrderPricing,
  calculateCartPricing,
} from '../src/modules/orders/pricing.service.js';

describe('Pricing service (unit)', () => {
  it('returns zeroed pricing for an empty subtotal', () => {
    expect(calculateCartPricing(0)).toEqual({
      subtotalPaise: 0,
      deliveryFeePaise: 0,
      taxPaise: 0,
      discountPaise: 0,
      totalPaise: 0,
      currency: 'INR',
    });
  });

  it('computes integer paise delivery fee, rounded 5% tax, discount=0, and total', () => {
    // 21900 * 500 / 10000 = 1095
    expect(calculateCartPricing(21900)).toEqual({
      subtotalPaise: 21900,
      deliveryFeePaise: DEFAULT_PRICING_POLICY.deliveryFeePaise,
      taxPaise: 1095,
      discountPaise: 0,
      totalPaise: 21900 + DEFAULT_PRICING_POLICY.deliveryFeePaise + 1095,
      currency: 'INR',
    });

    // 1010 * 500 / 10000 = 50.5 -> Math.round = 51
    expect(calculateCartPricing(1010).taxPaise).toBe(51);
  });

  it('rejects negative, non-integer, or unsafe-integer subtotals', () => {
    expect(() => calculateCartPricing(-100)).toThrow(AppError);
    expect(() => calculateCartPricing(199.5)).toThrow(AppError);
    expect(() => calculateCartPricing(Number.NaN)).toThrow(AppError);
    expect(() => calculateCartPricing(Number.MAX_SAFE_INTEGER)).toThrow(AppError);
  });

  it('rejects empty cart and invalid quantities before querying foods', async () => {
    await expect(calculateAuthoritativeOrderPricing([])).rejects.toMatchObject({
      statusCode: 400,
      code: 'CART_EMPTY',
    });

    await expect(
      calculateAuthoritativeOrderPricing([{ foodId: new Types.ObjectId(), quantity: 0 }]),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_ORDER_QUANTITY',
    });

    await expect(
      calculateAuthoritativeOrderPricing([
        { foodId: new Types.ObjectId(), quantity: ORDER_MAX_ITEM_QUANTITY + 1 },
      ]),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_ORDER_QUANTITY',
    });
  });
});

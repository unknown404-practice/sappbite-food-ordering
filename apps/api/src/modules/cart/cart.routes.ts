import {
  addCartItemRequestSchema,
  updateCartItemRequestSchema,
  type ApiSuccessResponse,
  type CartDto,
} from '@sappbite/contracts';
import { Router } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { createRequireAuth, requireRole } from '../../middleware/auth.js';
import { getRequestId } from '../../middleware/request-id.js';
import type { AuthTokenConfig } from '../auth/tokens.js';
import {
  addCartItem,
  clearCustomerCart,
  getCustomerCart,
  removeCartItem,
  updateCartItemQuantity,
} from './cart.service.js';

export interface CreateCartRouterOptions {
  authConfig: AuthTokenConfig;
}

export function createCartRouter(options: CreateCartRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authConfig);

  router.use('/cart', requireAuth, requireRole('customer'));

  router.get('/cart', async (req, res) => {
    const data = await getCustomerCart(req.auth!.userId);
    const payload: ApiSuccessResponse<CartDto> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  router.post('/cart/items', async (req, res) => {
    const input = parseWithSchema(
      addCartItemRequestSchema,
      req.body,
      'Please check the cart item payload.',
    );
    const data = await addCartItem(req.auth!.userId, input);
    const payload: ApiSuccessResponse<CartDto> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  router.patch('/cart/items/:foodId', async (req, res) => {
    const foodId = req.params['foodId'] ?? '';
    const input = parseWithSchema(
      updateCartItemRequestSchema,
      req.body,
      'Please provide a valid item quantity.',
    );
    const data = await updateCartItemQuantity(req.auth!.userId, foodId, input);
    const payload: ApiSuccessResponse<CartDto> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  router.delete('/cart/items/:foodId', async (req, res) => {
    const foodId = req.params['foodId'] ?? '';
    const data = await removeCartItem(req.auth!.userId, foodId);
    const payload: ApiSuccessResponse<CartDto> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  router.delete('/cart', async (req, res) => {
    const data = await clearCustomerCart(req.auth!.userId);
    const payload: ApiSuccessResponse<CartDto> = {
      success: true,
      data,
      meta: { requestId: getRequestId(res.locals) },
    };
    res.status(200).json(payload);
  });

  return router;
}

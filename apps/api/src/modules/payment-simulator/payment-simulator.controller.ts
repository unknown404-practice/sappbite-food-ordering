import type {
  ApiSuccessResponse,
  OrderPaymentHistoryData,
  PaymentAttemptDto,
  PaymentSimulationResultDto,
} from '@sappbite/contracts';
import { Router } from 'express';
import { parseWithSchema } from '../../lib/validation.js';
import { createRequireAuth, requireRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import { createRateLimiter } from '../../middleware/rate-limit.js';
import { getRequestId } from '../../middleware/request-id.js';
import type { AuthTokenConfig } from '../auth/tokens.js';
import {
  createPaymentSimulationRequestSchema,
  resolvePaymentSimulationRequestSchema,
} from './payment-simulator.schema.js';
import {
  executePaymentSimulation,
  getCustomerPaymentAttempt,
  getOrderPaymentHistory,
  resolveProcessingSimulation,
} from './payment-simulator.service.js';
import {
  DEFAULT_PAYMENT_SIMULATOR_CONFIG,
  type PaymentSimulatorConfig,
} from './payment-simulator.types.js';

export interface CreatePaymentSimulatorRouterOptions {
  authConfig: AuthTokenConfig;
  simulatorConfig?: PaymentSimulatorConfig;
}

function readParam(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

export function createPaymentSimulatorRouter(options: CreatePaymentSimulatorRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authConfig);
  const simulatorConfig = options.simulatorConfig ?? DEFAULT_PAYMENT_SIMULATOR_CONFIG;
  const simulationLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 120,
    keyPrefix: 'payments:simulate',
    keyGenerator: (req) => req.auth?.userId ?? req.ip ?? req.socket.remoteAddress ?? 'unknown',
  });

  router.post(
    '/payments/simulations',
    requireAuth,
    requireRole('customer'),
    simulationLimiter,
    async (req, res) => {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }
      const body = parseWithSchema(
        createPaymentSimulationRequestSchema,
        req.body,
        'Invalid payment simulation request.',
      );
      const { result, created } = await executePaymentSimulation(
        req.auth.userId,
        body,
        simulatorConfig,
      );
      const payload: ApiSuccessResponse<PaymentSimulationResultDto> = {
        success: true,
        data: result,
        meta: { requestId: getRequestId(res.locals) },
      };
      res.status(created ? 201 : 200).json(payload);
    },
  );

  router.get(
    '/payments/simulations/:attemptId',
    requireAuth,
    requireRole('customer'),
    async (req, res) => {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }
      const attemptId = readParam(req.params['attemptId']);
      const data = await getCustomerPaymentAttempt(req.auth.userId, attemptId);
      const payload: ApiSuccessResponse<PaymentAttemptDto> = {
        success: true,
        data,
        meta: { requestId: getRequestId(res.locals) },
      };
      res.status(200).json(payload);
    },
  );

  router.get(
    '/orders/:orderId/payment-history',
    requireAuth,
    requireRole('customer'),
    async (req, res) => {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }
      const orderId = readParam(req.params['orderId']);
      const data = await getOrderPaymentHistory(orderId, {
        userId: req.auth.userId,
        role: req.auth.role,
      });
      const payload: ApiSuccessResponse<OrderPaymentHistoryData> = {
        success: true,
        data,
        meta: { requestId: getRequestId(res.locals) },
      };
      res.status(200).json(payload);
    },
  );

  router.get(
    '/admin/orders/:orderId/payment-history',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }
      const orderId = readParam(req.params['orderId']);
      const data = await getOrderPaymentHistory(orderId, {
        userId: req.auth.userId,
        role: req.auth.role,
      });
      const payload: ApiSuccessResponse<OrderPaymentHistoryData> = {
        success: true,
        data,
        meta: { requestId: getRequestId(res.locals) },
      };
      res.status(200).json(payload);
    },
  );

  router.post(
    '/admin/payment-simulations/:attemptId/resolve',
    requireAuth,
    requireRole('admin'),
    async (req, res) => {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }
      const attemptId = readParam(req.params['attemptId']);
      const body = parseWithSchema(
        resolvePaymentSimulationRequestSchema,
        req.body,
        'Invalid payment simulation resolution request.',
      );
      const data = await resolveProcessingSimulation(
        req.auth.userId,
        attemptId,
        body,
        simulatorConfig,
      );
      const payload: ApiSuccessResponse<PaymentSimulationResultDto> = {
        success: true,
        data,
        meta: { requestId: getRequestId(res.locals) },
      };
      res.status(200).json(payload);
    },
  );

  return router;
}

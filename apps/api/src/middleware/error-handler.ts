import type { ApiErrorResponse } from '@sappbite/contracts';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { getRequestId } from './request-id.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly fields?: Record<string, string[]>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    fields?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    if (fields !== undefined) {
      this.fields = fields;
    }
  }
}

function isBodyParseSyntaxError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status === 400
  );
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  const requestId = getRequestId(res.locals);
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'The requested resource was not found.',
    },
    meta: { requestId },
  };
  res.status(404).json(body);
};

export function createErrorHandler(environment: 'development' | 'test' | 'production') {
  const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestId = getRequestId(res.locals);

    if (err instanceof AppError) {
      const errorPayload: ApiErrorResponse['error'] =
        err.fields !== undefined
          ? { code: err.code, message: err.message, fields: err.fields }
          : { code: err.code, message: err.message };

      const body: ApiErrorResponse = {
        success: false,
        error: errorPayload,
        meta: { requestId },
      };
      res.status(err.statusCode).json(body);
      return;
    }

    if (isBodyParseSyntaxError(err)) {
      const body: ApiErrorResponse = {
        success: false,
        error: {
          code: 'INVALID_JSON',
          message: 'Malformed JSON request body.',
        },
        meta: { requestId },
      };
      res.status(400).json(body);
      return;
    }

    if (environment !== 'test') {
      const message = err instanceof Error ? err.message : 'Unknown error';
      console.error(`[${requestId}] Unhandled API error: ${message}`);
    }

    const body: ApiErrorResponse = {
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred.',
      },
      meta: { requestId },
    };
    res.status(500).json(body);
  };

  return errorHandler;
}

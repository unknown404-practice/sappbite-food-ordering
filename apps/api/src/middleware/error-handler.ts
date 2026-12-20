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
    if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
      throw new RangeError(`AppError statusCode must be an integer between 400 and 599.`);
    }
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    if (fields !== undefined) {
      this.fields = fields;
    }
  }
}

interface HttpBodyError {
  status?: unknown;
  statusCode?: unknown;
  type?: unknown;
  code?: unknown;
  expose?: unknown;
}

const DECOMPRESSION_ERROR_CODES = new Set([
  'Z_DATA_ERROR',
  'Z_BUF_ERROR',
  'Z_NEED_DICT',
  'ERR_BROTLI_DECOMPRESSION_FAILED',
]);

function getHttpErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const candidate = error as HttpBodyError;
  if (typeof candidate.status === 'number') {
    return candidate.status;
  }
  if (typeof candidate.statusCode === 'number') {
    return candidate.statusCode;
  }
  return undefined;
}

function getBodyErrorType(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const candidate = error as HttpBodyError;
  return typeof candidate.type === 'string' ? candidate.type : undefined;
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const candidate = error as HttpBodyError;
  return typeof candidate.code === 'string' ? candidate.code : undefined;
}

function isExposedError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  return (error as HttpBodyError).expose === true;
}

function isBodyParseSyntaxError(error: unknown): boolean {
  return (
    (error instanceof SyntaxError && getHttpErrorStatus(error) === 400) ||
    getBodyErrorType(error) === 'entity.parse.failed'
  );
}

function isInvalidUriError(error: unknown): boolean {
  return error instanceof URIError && getHttpErrorStatus(error) === 400;
}

function isPayloadTooLargeError(error: unknown): boolean {
  return getBodyErrorType(error) === 'entity.too.large' || getHttpErrorStatus(error) === 413;
}

function isUnsupportedMediaError(error: unknown): boolean {
  const type = getBodyErrorType(error);
  return (
    type === 'charset.unsupported' ||
    type === 'encoding.unsupported' ||
    getHttpErrorStatus(error) === 415
  );
}

function isClientBadRequestError(error: unknown): boolean {
  const type = getBodyErrorType(error);
  const code = getErrorCode(error);
  return (
    type === 'request.size.invalid' ||
    type === 'parameters.too.many' ||
    (code !== undefined && DECOMPRESSION_ERROR_CODES.has(code)) ||
    (getHttpErrorStatus(error) === 400 && isExposedError(error))
  );
}

function sanitizeLogMessage(raw: string): string {
  // Replace C0/C1 control characters and Unicode line separators to prevent log injection.
  let sanitized = '';
  for (const char of raw) {
    const code = char.charCodeAt(0);
    sanitized +=
      code <= 0x1f || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029
        ? ' '
        : char;
  }
  return sanitized;
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  const requestId = getRequestId(res.locals);
  if (!res.getHeader('x-request-id')) {
    res.setHeader('x-request-id', requestId);
  }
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
  const errorHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
    if (res.headersSent || res.destroyed || res.writableEnded) {
      if (res.headersSent) {
        next(err);
      }
      return;
    }

    if (getBodyErrorType(err) === 'request.aborted' && (req.destroyed || req.aborted)) {
      res.destroy();
      return;
    }

    const requestId = getRequestId(res.locals);
    if (!res.getHeader('x-request-id')) {
      res.setHeader('x-request-id', requestId);
    }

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

    if (isInvalidUriError(err)) {
      const body: ApiErrorResponse = {
        success: false,
        error: {
          code: 'INVALID_REQUEST_URI',
          message: 'Malformed URL encoding in request path.',
        },
        meta: { requestId },
      };
      res.status(400).json(body);
      return;
    }

    if (isPayloadTooLargeError(err)) {
      const body: ApiErrorResponse = {
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds the maximum allowed size.',
        },
        meta: { requestId },
      };
      res.status(413).json(body);
      return;
    }

    if (isUnsupportedMediaError(err)) {
      const body: ApiErrorResponse = {
        success: false,
        error: {
          code: 'UNSUPPORTED_MEDIA_TYPE',
          message: 'Unsupported request body encoding or charset.',
        },
        meta: { requestId },
      };
      res.status(415).json(body);
      return;
    }

    if (isClientBadRequestError(err)) {
      const body: ApiErrorResponse = {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Invalid or unreadable request.',
        },
        meta: { requestId },
      };
      res.status(400).json(body);
      return;
    }

    if (environment !== 'test') {
      const message = err instanceof Error ? err.message : 'Unknown error';
      console.error(`[${requestId}] Unhandled API error: ${sanitizeLogMessage(message)}`);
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

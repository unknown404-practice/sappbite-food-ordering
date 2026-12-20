import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

export function getRequestId(locals: Record<string, unknown>): string {
  const value = locals['requestId'];
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  const generated = `req_${randomUUID()}`;
  locals['requestId'] = generated;
  return generated;
}

export const requestIdMiddleware: RequestHandler = (req, res, next) => {
  const inbound = req.header('x-request-id')?.trim();
  const requestId =
    inbound && SAFE_REQUEST_ID_PATTERN.test(inbound) ? inbound : `req_${randomUUID()}`;

  res.locals['requestId'] = requestId;
  res.setHeader('x-request-id', requestId);
  next();
};

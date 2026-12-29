import type { UserRole } from '@sappbite/contracts';
import type { Request, RequestHandler } from 'express';
import { Types } from 'mongoose';
import { SessionModel, UserModel } from '../models/index.js';
import { verifyAccessToken, type AuthTokenConfig } from '../modules/auth/tokens.js';
import { AppError } from './error-handler.js';

export interface AuthContext {
  userId: string;
  role: UserRole;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }

  const spaceIndex = header.indexOf(' ');
  if (spaceIndex <= 0) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }

  const scheme = header.slice(0, spaceIndex);
  const token = header.slice(spaceIndex + 1).trim();
  if (scheme.toLowerCase() !== 'bearer' || token.length === 0 || /\s/u.test(token)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }

  return token;
}

export function createRequireAuth(tokenConfig: AuthTokenConfig): RequestHandler {
  return async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');

      const token = extractBearerToken(req);
      const claims = verifyAccessToken(token, tokenConfig);

      if (!Types.ObjectId.isValid(claims.sub)) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is invalid or expired.');
      }

      const user = await UserModel.findById(claims.sub).select('role isActive').lean();
      if (!user || !user.isActive) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
      }

      if (claims.sid !== undefined) {
        if (!Types.ObjectId.isValid(claims.sid)) {
          throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is invalid or expired.');
        }
        const activeSession = await SessionModel.exists({
          _id: claims.sid,
          userId: claims.sub,
          $or: [{ revokedAt: { $exists: false } }, { revokedAt: null }],
          expiresAt: { $gt: new Date() },
        });
        if (!activeSession) {
          throw new AppError(401, 'UNAUTHORIZED', 'Session has been revoked or expired.');
        }
      }

      req.auth = {
        userId: claims.sub,
        role: user.role,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireRole(...allowedRoles: readonly UserRole[]): RequestHandler {
  const allowed = new Set<UserRole>(allowedRoles);

  return (req, _res, next) => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    if (!allowed.has(req.auth.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
      return;
    }

    next();
  };
}

export function getAuthContext(req: Request): AuthContext {
  if (!req.auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }
  return req.auth;
}

export function assertResourceOwnership(
  auth: AuthContext,
  ownerUserId: string,
  options?: { allowAdmin?: boolean },
): void {
  if (options?.allowAdmin && auth.role === 'admin') {
    return;
  }

  if (auth.userId !== ownerUserId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this resource.');
  }
}

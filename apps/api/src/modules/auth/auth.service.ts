import {
  normalizeEmail,
  type AdminRegisterRequest,
  type AuthSessionData,
  type LoginRequest,
  type LogoutData,
  type RegisterRequest,
  type UserDto,
} from '@sappbite/contracts';
import { Types } from 'mongoose';
import { AppError } from '../../middleware/error-handler.js';
import { SessionModel, UserModel } from '../../models/index.js';
import type { UserDocument } from '../../models/user.model.js';
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from './password.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  type AuthTokenConfig,
} from './tokens.js';

export interface SessionClientMetadata {
  userAgent?: string | undefined;
  ipAddress?: string | undefined;
}

export interface AuthSessionResult extends AuthSessionData {
  refreshToken: string;
  refreshExpiresAt: Date;
}

const ACTIVE_SESSION_FILTER = {
  $or: [{ revokedAt: { $exists: false } }, { revokedAt: null }],
};
const ROTATION_GRACE_WINDOW_MS = 10_000;

interface LeanUserRecord extends UserDocument {
  _id: Types.ObjectId;
}

function isDuplicateEmailError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as {
    code?: unknown;
    keyPattern?: unknown;
    keyValue?: unknown;
    message?: unknown;
  };
  if (candidate.code !== 11000) {
    return false;
  }
  if (
    candidate.keyPattern &&
    typeof candidate.keyPattern === 'object' &&
    'emailNormalized' in candidate.keyPattern
  ) {
    return true;
  }
  if (
    candidate.keyValue &&
    typeof candidate.keyValue === 'object' &&
    'emailNormalized' in candidate.keyValue
  ) {
    return true;
  }
  return typeof candidate.message === 'string' && candidate.message.includes('emailNormalized');
}

export function toUserDto(user: LeanUserRecord): UserDto {
  const base: UserDto = {
    id: user._id.toString(),
    name: user.name,
    email: user.emailNormalized,
    role: user.role,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };

  if (user.phone !== undefined) {
    base.phone = user.phone;
  }

  return base;
}

async function createSessionForUser(
  user: LeanUserRecord,
  meta: SessionClientMetadata,
  tokenConfig: AuthTokenConfig,
): Promise<AuthSessionResult> {
  const refreshToken = generateRefreshToken();
  const refreshTokenHash = hashRefreshToken(refreshToken, tokenConfig.refreshSecret);
  const refreshExpiresAt = new Date(Date.now() + tokenConfig.refreshTtlDays * 24 * 60 * 60 * 1000);

  const session = await SessionModel.create({
    userId: user._id,
    refreshTokenHash,
    ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 512) } : {}),
    ...(meta.ipAddress ? { ipAddress: meta.ipAddress.slice(0, 64) } : {}),
    expiresAt: refreshExpiresAt,
  });

  const { token: accessToken, expiresInSeconds } = signAccessToken(
    { sub: user._id.toString(), role: user.role, sid: session._id.toString() },
    tokenConfig,
  );

  return {
    user: toUserDto(user),
    accessToken,
    expiresInSeconds,
    refreshToken,
    refreshExpiresAt,
  };
}

export async function registerCustomer(
  input: RegisterRequest,
  meta: SessionClientMetadata,
  tokenConfig: AuthTokenConfig,
): Promise<AuthSessionResult> {
  const emailNormalized = normalizeEmail(input.email);

  const existing = await UserModel.exists({ emailNormalized });
  if (existing) {
    throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
  }

  const passwordHash = await hashPassword(input.password);

  let createdUser: LeanUserRecord;
  try {
    const doc = await UserModel.create({
      name: input.name,
      emailNormalized,
      passwordHash,
      role: 'customer',
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      isActive: true,
    });
    createdUser = doc.toObject();
  } catch (error) {
    if (isDuplicateEmailError(error)) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
    }
    throw error;
  }

  return createSessionForUser(createdUser, meta, tokenConfig);
}

export async function registerAdmin(
  input: AdminRegisterRequest,
  meta: SessionClientMetadata,
  tokenConfig: AuthTokenConfig,
): Promise<AuthSessionResult> {
  const emailNormalized = normalizeEmail(input.email);

  const existing = await UserModel.exists({ emailNormalized });
  if (existing) {
    throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
  }

  const passwordHash = await hashPassword(input.password);

  let createdUser: LeanUserRecord;
  try {
    const doc = await UserModel.create({
      name: input.name,
      emailNormalized,
      passwordHash,
      role: 'admin',
      isActive: true,
    });
    createdUser = doc.toObject();
  } catch (error) {
    if (isDuplicateEmailError(error)) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists.');
    }
    throw error;
  }

  return createSessionForUser(createdUser, meta, tokenConfig);
}

export async function loginUser(
  input: LoginRequest,
  meta: SessionClientMetadata,
  tokenConfig: AuthTokenConfig,
): Promise<AuthSessionResult> {
  const emailNormalized = normalizeEmail(input.email);
  const user = await UserModel.findOne({ emailNormalized }).select('+passwordHash').lean();

  if (!user) {
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);
  if (!passwordValid || !user.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  return createSessionForUser(user, meta, tokenConfig);
}

export async function refreshUserSession(
  refreshToken: string | undefined,
  meta: SessionClientMetadata,
  tokenConfig: AuthTokenConfig,
): Promise<AuthSessionResult> {
  if (!refreshToken) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh session is missing or invalid.');
  }

  const refreshTokenHash = hashRefreshToken(refreshToken, tokenConfig.refreshSecret);
  const existingSession = await SessionModel.findOne({ refreshTokenHash }).lean();

  if (!existingSession) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh session is missing or invalid.');
  }

  if (existingSession.revokedAt) {
    const withinGraceWindow =
      Boolean(existingSession.replacedBySessionId) &&
      Date.now() - existingSession.revokedAt.getTime() <= ROTATION_GRACE_WINDOW_MS;
    if (withinGraceWindow) {
      throw new AppError(
        401,
        'SESSION_EXPIRED',
        'Session already rotated. Please retry with the latest session.',
      );
    }
    await SessionModel.updateMany(
      { userId: existingSession.userId, ...ACTIVE_SESSION_FILTER },
      { $set: { revokedAt: new Date() } },
    );
    throw new AppError(401, 'SESSION_REVOKED', 'Session was revoked. Please sign in again.');
  }

  const now = new Date();
  if (existingSession.expiresAt.getTime() <= now.getTime()) {
    await SessionModel.updateOne(
      { _id: existingSession._id, ...ACTIVE_SESSION_FILTER },
      { $set: { revokedAt: now } },
    );
    throw new AppError(401, 'SESSION_EXPIRED', 'Session expired. Please sign in again.');
  }

  const user = await UserModel.findById(existingSession.userId).lean();
  if (!user || !user.isActive) {
    await SessionModel.updateOne(
      { _id: existingSession._id, ...ACTIVE_SESSION_FILTER },
      { $set: { revokedAt: now } },
    );
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }

  const nextRefreshToken = generateRefreshToken();
  const nextRefreshTokenHash = hashRefreshToken(nextRefreshToken, tokenConfig.refreshSecret);
  const nextExpiresAt = new Date(Date.now() + tokenConfig.refreshTtlDays * 24 * 60 * 60 * 1000);

  const replacementSession = await SessionModel.create({
    userId: user._id,
    refreshTokenHash: nextRefreshTokenHash,
    ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 512) } : {}),
    ...(meta.ipAddress ? { ipAddress: meta.ipAddress.slice(0, 64) } : {}),
    expiresAt: nextExpiresAt,
  });

  const rotated = await SessionModel.findOneAndUpdate(
    { _id: existingSession._id, ...ACTIVE_SESSION_FILTER },
    { $set: { revokedAt: now, replacedBySessionId: replacementSession._id } },
    { returnDocument: 'before' },
  ).lean();

  if (!rotated) {
    await SessionModel.deleteOne({ _id: replacementSession._id });
    const latestSession = await SessionModel.findById(existingSession._id).lean();
    const withinGraceWindow =
      Boolean(latestSession?.revokedAt && latestSession.replacedBySessionId) &&
      Date.now() - (latestSession?.revokedAt?.getTime() ?? 0) <= ROTATION_GRACE_WINDOW_MS;
    if (withinGraceWindow) {
      throw new AppError(
        401,
        'SESSION_EXPIRED',
        'Session already rotated. Please retry with the latest session.',
      );
    }
    await SessionModel.updateMany(
      { userId: existingSession.userId, ...ACTIVE_SESSION_FILTER },
      { $set: { revokedAt: new Date() } },
    );
    throw new AppError(401, 'SESSION_REVOKED', 'Session was revoked. Please sign in again.');
  }

  const { token: accessToken, expiresInSeconds } = signAccessToken(
    { sub: user._id.toString(), role: user.role, sid: replacementSession._id.toString() },
    tokenConfig,
  );

  return {
    user: toUserDto(user),
    accessToken,
    expiresInSeconds,
    refreshToken: nextRefreshToken,
    refreshExpiresAt: nextExpiresAt,
  };
}

export async function logoutUserSession(
  refreshToken: string | undefined,
  tokenConfig: AuthTokenConfig,
): Promise<LogoutData> {
  if (refreshToken) {
    const refreshTokenHash = hashRefreshToken(refreshToken, tokenConfig.refreshSecret);
    await SessionModel.updateOne(
      { refreshTokenHash, ...ACTIVE_SESSION_FILTER },
      { $set: { revokedAt: new Date() } },
    );
  }

  return { loggedOut: true };
}

export async function getCurrentUserProfile(userId: string): Promise<UserDto> {
  if (!Types.ObjectId.isValid(userId)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }
  const user = await UserModel.findById(userId).lean();
  if (!user || !user.isActive) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }
  return toUserDto(user);
}

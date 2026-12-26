import type { z } from 'zod';
import { AppError } from '../middleware/error-handler.js';

export function formatZodFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
  fallbackKey = 'body',
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : fallbackKey;
    const existing = fields[key];
    if (existing) {
      existing.push(issue.message);
    } else {
      fields[key] = [issue.message];
    }
  }
  return fields;
}

export function parseWithSchema<TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown,
  message: string,
  fallbackKey = 'body',
): z.infer<TSchema> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      message,
      formatZodFieldErrors(parsed.error.issues, fallbackKey),
    );
  }
  return parsed.data;
}

export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isMongoDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

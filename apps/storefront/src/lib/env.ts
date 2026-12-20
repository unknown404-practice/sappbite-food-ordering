export const DEFAULT_API_BASE_URL = 'http://localhost:4001/api/v1';

export function resolveApiBaseUrl(rawValue?: string): string {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return DEFAULT_API_BASE_URL;
  }
  return trimmed.replace(/\/+$/, '');
}

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

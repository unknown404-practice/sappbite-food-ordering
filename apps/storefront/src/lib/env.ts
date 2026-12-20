export const DEFAULT_API_BASE_URL = 'http://localhost:4001/api/v1';

export function resolveApiBaseUrl(rawValue?: string): string {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return DEFAULT_API_BASE_URL;
  }

  const normalized = trimmed.replace(/\/+$/, '');
  if (!normalized) {
    throw new Error(
      `Invalid VITE_API_BASE_URL "${trimmed}". Expected an http(s) URL or a relative path starting with "/".`,
    );
  }

  if (normalized.startsWith('/')) {
    if (!normalized.startsWith('//') && !normalized.includes('?') && !normalized.includes('#')) {
      return normalized;
    }
  } else {
    try {
      const parsed = new URL(normalized);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        !parsed.username &&
        !parsed.password &&
        !parsed.search &&
        !parsed.hash
      ) {
        return normalized;
      }
    } catch {
      // Fall through to validation error.
    }
  }

  throw new Error(
    `Invalid VITE_API_BASE_URL "${trimmed}". Expected an http(s) URL without credentials, query, or hash, or a relative path starting with "/".`,
  );
}

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

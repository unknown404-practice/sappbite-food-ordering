export const DEFAULT_API_BASE_URL = 'http://localhost:4001/api/v1';

const HTTP_SCHEME_PREFIX_PATTERN = /^https?:\/\//i;

function hasControlOrWhitespace(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 0x20 || (code >= 0x7f && code <= 0x9f) || /\s/.test(char)) {
      return true;
    }
  }
  return false;
}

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

  const hasForbiddenChars =
    hasControlOrWhitespace(normalized) ||
    normalized.includes('\\') ||
    normalized.includes('?') ||
    normalized.includes('#');

  if (!hasForbiddenChars) {
    if (normalized.startsWith('/')) {
      if (!normalized.startsWith('//')) {
        return normalized;
      }
    } else if (HTTP_SCHEME_PREFIX_PATTERN.test(normalized)) {
      const schemeEnd = normalized.indexOf('://');
      const authority = normalized.slice(schemeEnd + 3).split('/')[0] ?? '';
      if (!authority.includes('@')) {
        try {
          const parsed = new URL(normalized);
          if (
            (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
            parsed.hostname.length > 0 &&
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
    }
  }

  throw new Error(
    `Invalid VITE_API_BASE_URL "${trimmed}". Expected an http(s) URL without credentials, query, or hash, or a relative path starting with "/".`,
  );
}

function alignLoopbackApiBaseUrl(apiBaseUrl: string): string {
  if (typeof window === 'undefined' || !HTTP_SCHEME_PREFIX_PATTERN.test(apiBaseUrl)) {
    return apiBaseUrl;
  }
  const pageHost = window.location.hostname;
  if (pageHost !== 'localhost' && pageHost !== '127.0.0.1') {
    return apiBaseUrl;
  }
  try {
    const parsed = new URL(apiBaseUrl);
    if (
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      parsed.hostname !== pageHost
    ) {
      parsed.hostname = pageHost;
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // Keep original URL if parsing fails.
  }
  return apiBaseUrl;
}

export const API_BASE_URL = alignLoopbackApiBaseUrl(
  resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
);

export const DEFAULT_API_BASE_URL = 'http://localhost:4001/api/v1';
export const DEFAULT_STOREFRONT_URL = 'http://localhost:5174';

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

function resolveHttpUrl(
  rawValue: string | undefined,
  defaultValue: string,
  envName: string,
  allowRelative: boolean,
): string {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return defaultValue;
  }

  const normalized = trimmed.replace(/\/+$/, '');
  if (!normalized) {
    throw new Error(
      `Invalid ${envName} "${trimmed}". Expected an http(s) URL${allowRelative ? ' or a relative path starting with "/"' : ''}.`,
    );
  }

  const hasForbiddenChars =
    hasControlOrWhitespace(normalized) ||
    normalized.includes('\\') ||
    normalized.includes('?') ||
    normalized.includes('#');

  if (!hasForbiddenChars) {
    if (allowRelative && normalized.startsWith('/')) {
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
    `Invalid ${envName} "${trimmed}". Expected an http(s) URL without credentials, query, or hash${allowRelative ? ', or a relative path starting with "/"' : ''}.`,
  );
}

export function resolveApiBaseUrl(rawValue?: string): string {
  return resolveHttpUrl(rawValue, DEFAULT_API_BASE_URL, 'VITE_API_BASE_URL', true);
}

export function resolveStorefrontUrl(rawValue?: string): string {
  return resolveHttpUrl(rawValue, DEFAULT_STOREFRONT_URL, 'VITE_STOREFRONT_URL', false);
}

function alignLoopbackUrl(targetUrl: string): string {
  if (typeof window === 'undefined' || !HTTP_SCHEME_PREFIX_PATTERN.test(targetUrl)) {
    return targetUrl;
  }
  const pageHost = window.location.hostname;
  if (pageHost !== 'localhost' && pageHost !== '127.0.0.1') {
    return targetUrl;
  }
  try {
    const parsed = new URL(targetUrl);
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
  return targetUrl;
}

export const API_BASE_URL = alignLoopbackUrl(resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL));
export const STOREFRONT_URL = alignLoopbackUrl(
  resolveStorefrontUrl(import.meta.env.VITE_STOREFRONT_URL),
);

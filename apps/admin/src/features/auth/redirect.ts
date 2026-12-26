interface RedirectLocationState {
  from?: string;
}

const INTERNAL_DUMMY_ORIGIN = 'https://sappbite.local';
const MAX_REDIRECT_LENGTH = 2048;

function hasControlChars(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

/**
 * Validates post-authentication redirect state against open-redirect and
 * protocol-relative bypasses, returning a normalized relative route.
 */
export function getSafeRedirectTarget(state: unknown, fallback = '/dashboard'): string {
  if (typeof state !== 'object' || state === null || !('from' in state)) {
    return fallback;
  }

  const candidate = (state as RedirectLocationState).from;
  if (
    typeof candidate !== 'string' ||
    candidate.length === 0 ||
    candidate.length > MAX_REDIRECT_LENGTH ||
    hasControlChars(candidate) ||
    candidate.includes('\\') ||
    candidate.includes('@') ||
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    /^\/(?:%2f|%5c)/i.test(candidate)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(candidate, INTERNAL_DUMMY_ORIGIN);
    if (
      parsed.origin !== INTERNAL_DUMMY_ORIGIN ||
      !parsed.pathname.startsWith('/') ||
      parsed.pathname.startsWith('//') ||
      parsed.pathname.startsWith('/login') ||
      parsed.pathname.startsWith('/register')
    ) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

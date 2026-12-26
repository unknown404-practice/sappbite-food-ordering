import { describe, expect, it } from 'vitest';
import { getSafeRedirectTarget } from '../src/features/auth/redirect';

describe('storefront getSafeRedirectTarget', () => {
  it('allows safe internal routes including query and hash', () => {
    expect(getSafeRedirectTarget({ from: '/menu?category=Pizza#featured' })).toBe(
      '/menu?category=Pizza#featured',
    );
    expect(getSafeRedirectTarget({ from: '/orders/123' })).toBe('/orders/123');
  });

  it('rejects open-redirect bypass payloads and auth loop paths', () => {
    const maliciousTargets = [
      'https://evil.com',
      'http://evil.com/login',
      '//evil.com',
      '///evil.com',
      '/\\evil.com',
      '/\\\\evil.com',
      '/%2fevil.com',
      '/%2Fevil.com',
      '/%5cevil.com',
      'https://sappbite.local@evil.com',
      '/menu@evil.com',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '/menu\r\nLocation: https://evil.com',
      '/menu\t',
      '/login',
      '/login?next=https://evil.com',
      '/register',
      '',
      '   ',
      'relative/path',
    ];

    for (const target of maliciousTargets) {
      expect(getSafeRedirectTarget({ from: target })).toBe('/');
    }
    expect(getSafeRedirectTarget(null)).toBe('/');
    expect(getSafeRedirectTarget({})).toBe('/');
  });
});

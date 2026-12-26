import { describe, expect, it } from 'vitest';
import { getSafeRedirectTarget } from '../src/features/auth/redirect';

describe('admin getSafeRedirectTarget', () => {
  it('allows safe internal routes including query and hash', () => {
    expect(getSafeRedirectTarget({ from: '/foods?active=true' })).toBe('/foods?active=true');
    expect(getSafeRedirectTarget({ from: '/orders/ord_1' })).toBe('/orders/ord_1');
  });

  it('rejects open-redirect bypass payloads and auth loop paths', () => {
    const maliciousTargets = [
      'https://evil.com',
      '//evil.com',
      '/\\evil.com',
      '/%2fevil.com',
      '/%5cevil.com',
      'https://sappbite.local@evil.com',
      '/dashboard@evil.com',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '/foods\n',
      '/login',
      '/register',
      '',
    ];

    for (const target of maliciousTargets) {
      expect(getSafeRedirectTarget({ from: target })).toBe('/dashboard');
    }
    expect(getSafeRedirectTarget(undefined)).toBe('/dashboard');
  });
});

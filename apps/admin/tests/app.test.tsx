import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { setAccessToken } from '../src/lib/api-client';
import { DEFAULT_API_BASE_URL, resolveApiBaseUrl } from '../src/lib/env';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Admin shell & auth', () => {
  beforeEach(() => {
    setAccessToken(null);
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(401, {
          success: false,
          error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session.' },
          meta: { requestId: 'req_init' },
        }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('redirects unauthenticated /dashboard to /login and renders enabled sign-in form', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /admin sign in/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /storefront/i })).toHaveAttribute(
      'href',
      'http://localhost:5174',
    );
    expect(screen.getByLabelText(/email/i)).toBeEnabled();
    expect(screen.getByLabelText(/password/i)).toBeEnabled();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeEnabled();
    expect(screen.getByText(/SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED/i)).toBeInTheDocument();
  });

  it('rejects customer accounts from signing into the admin console', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(401, {
          success: false,
          error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session.' },
          meta: { requestId: 'req_1' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          success: true,
          data: {
            user: {
              id: '65a000000000000000000010',
              name: 'Customer User',
              email: 'customer@example.com',
              role: 'customer',
              isActive: true,
              createdAt: '2026-12-22T00:00:00.000Z',
              updatedAt: '2026-12-22T00:00:00.000Z',
            },
            accessToken: 'cust-token',
            expiresInSeconds: 900,
          },
          meta: { requestId: 'req_2' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          success: true,
          data: { loggedOut: true },
          meta: { requestId: 'req_3' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: /admin sign in/i });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'customer@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'Password123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/administrator access is required/i);
    });
    expect(
      screen.queryByRole('heading', { name: /operations dashboard/i }),
    ).not.toBeInTheDocument();
  });

  it('restores admin session on refresh and allows sign out without localStorage', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: {
                id: '65a000000000000000000099',
                name: 'SappBite Admin',
                email: 'admin@sappbite.local',
                role: 'admin',
                isActive: true,
                createdAt: '2026-12-22T00:00:00.000Z',
                updatedAt: '2026-12-22T00:00:00.000Z',
              },
              accessToken: 'admin-memory-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_refresh' },
          }),
        );
      }
      if (url.endsWith('/admin/dashboard')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              totalFoods: 32,
              availableFoods: 30,
              unavailableFoods: 2,
              archivedFoods: 0,
              categoryCount: 8,
              totalOrders: 0,
              pendingOrders: 0,
              totalSimulatedRevenuePaise: 0,
              totalCustomers: 1,
              paymentMode: 'SIMULATION_ONLY',
            },
            meta: { requestId: 'req_dash' },
          }),
        );
      }
      if (url.endsWith('/auth/logout')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { loggedOut: true },
            meta: { requestId: 'req_logout' },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /operations dashboard/i }),
    ).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    fireEvent.click(screen.getAllByRole('button', { name: /sign out/i })[0]!);
    expect(await screen.findByRole('heading', { name: /admin sign in/i })).toBeInTheDocument();
  });

  it('renders 404 card for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/unknown-admin-route']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /admin page not found/i })).toBeInTheDocument();
  });

  it('normalizes configured API base URL and falls back cleanly', () => {
    expect(resolveApiBaseUrl(undefined)).toBe(DEFAULT_API_BASE_URL);
    expect(resolveApiBaseUrl('')).toBe(DEFAULT_API_BASE_URL);
    expect(resolveApiBaseUrl('http://localhost:4001/api/v1/')).toBe('http://localhost:4001/api/v1');
    expect(resolveApiBaseUrl('https://api.sappbite.example/api/v1/')).toBe(
      'https://api.sappbite.example/api/v1',
    );
    expect(resolveApiBaseUrl('/api/v1/')).toBe('/api/v1');
  });

  it.each([
    '///',
    '//evil.example/api/v1',
    '/\\evil.example',
    '/api/v1\\evil',
    'javascript:alert(1)',
    'http:localhost:4001/api/v1',
    'http://user:pass@localhost:4001/api/v1',
    'http://:@localhost:4001/api/v1',
    'http://@localhost:4001/api/v1',
    'http://localhost:4001/api/v1?debug=1',
    'http://localhost:4001/api/v1?',
    'http://localhost:4001/api/v1?/',
    'http://localhost:4001/api/v1#frag',
    'http://localhost:4001/api/v1#',
    'http://localhost:4001/\tapi/v1',
    '/api/v1?debug=1',
    '/api/\nv1',
    'not-a-url',
  ])('rejects invalid API base URL: %s', (rawValue) => {
    expect(() => resolveApiBaseUrl(rawValue)).toThrow('Invalid VITE_API_BASE_URL');
  });

  it('does not let a stale initial refresh clobber a newer admin login session', async () => {
    let resolveInitialRefresh!: (value: Response) => void;
    const initialRefreshPromise = new Promise<Response>((resolve) => {
      resolveInitialRefresh = resolve;
    });

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/auth/refresh')) {
        return initialRefreshPromise;
      }
      if (url.endsWith('/auth/login')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: {
                id: '65a000000000000000000099',
                name: 'SappBite Admin',
                email: 'admin@sappbite.local',
                role: 'admin',
                isActive: true,
                createdAt: '2026-12-22T00:00:00.000Z',
                updatedAt: '2026-12-22T00:00:00.000Z',
              },
              accessToken: 'admin-jwt-winner',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_admin_login' },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'admin@sappbite.local' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'AdminPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /operations dashboard/i })).toBeInTheDocument();
    });

    resolveInitialRefresh(
      jsonResponse(401, {
        success: false,
        error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session.' },
        meta: { requestId: 'req_stale' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /operations dashboard/i })).toBeInTheDocument();
    });
  });

  it('treats malformed /auth/refresh payloads as unauthenticated instead of forbidden', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        jsonResponse(200, {
          success: true,
          data: {
            user: {},
            accessToken: 'malformed-token',
            expiresInSeconds: 900,
          },
          meta: { requestId: 'req_bad' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /admin sign in/i })).toBeInTheDocument();
    });
    expect(screen.queryByRole('heading', { name: /administrator access required/i })).toBeNull();
  });
});

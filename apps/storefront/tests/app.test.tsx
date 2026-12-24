import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { AuthProvider } from '../src/features/auth/AuthContext';
import { useAuth } from '../src/features/auth/auth-context';
import {
  apiRequest,
  getAccessToken,
  refreshAccessSession,
  setAccessToken,
} from '../src/lib/api-client';
import { DEFAULT_API_BASE_URL, resolveApiBaseUrl } from '../src/lib/env';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Storefront shell', () => {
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
  it('renders branding, primary navigation, and simulation notice on home route', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /honest kitchen craft/i })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /admin console/i })).toHaveAttribute(
      'href',
      'http://localhost:5175',
    );
    expect(screen.getByText(/SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /popular on the menu/i })).toBeInTheDocument();
    });
  });

  it('renders live menu page on /menu route', async () => {
    render(
      <MemoryRouter initialEntries={['/menu']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: 'Menu' })).toBeInTheDocument();
    expect(screen.getByRole('search')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'All' })).toBeInTheDocument();
    });
  });

  it('renders 404 page for unknown routes', () => {
    render(
      <MemoryRouter initialEntries={['/missing-page']}>
        <App />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
  });

  it('normalizes configured API base URL and falls back cleanly', () => {
    expect(resolveApiBaseUrl(undefined)).toBe(DEFAULT_API_BASE_URL);
    expect(resolveApiBaseUrl('   ')).toBe(DEFAULT_API_BASE_URL);
    expect(resolveApiBaseUrl('http://localhost:4001/api/v1///')).toBe(
      'http://localhost:4001/api/v1',
    );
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

  it('redirects unauthenticated /orders to /login after session check resolves', async () => {
    render(
      <MemoryRouter initialEntries={['/orders']}>
        <App />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /sign in to sappbite/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/please sign in to access that page/i)).toBeInTheDocument();
  });

  it('restores authenticated customer session on refresh and allows logout without localStorage', async () => {
    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: {
                id: '65a000000000000000000010',
                name: 'Alice Customer',
                email: 'alice@example.com',
                role: 'customer',
                isActive: true,
                createdAt: '2026-12-22T00:00:00.000Z',
                updatedAt: '2026-12-22T00:00:00.000Z',
              },
              accessToken: 'memory-only-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_refresh' },
          }),
        );
      }
      if (url.includes('/orders')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [],
              pagination: {
                page: 1,
                pageSize: 10,
                totalItems: 0,
                totalPages: 0,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_orders' },
          }),
        );
      }
      if (url.includes('/auth/logout')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { loggedOut: true },
            meta: { requestId: 'req_logout' },
          }),
        );
      }
      return Promise.resolve(
        jsonResponse(200, {
          success: true,
          data: {
            items: [],
            itemCount: 0,
            distinctItemCount: 0,
            hasUnavailableItems: false,
            notices: [],
            pricing: {
              subtotalPaise: 0,
              deliveryFeePaise: 0,
              taxPaise: 0,
              discountPaise: 0,
              totalPaise: 0,
              currency: 'INR',
            },
            pricingPolicy: { currency: 'INR', deliveryFeePaise: 4000, taxRateBps: 500 },
            updatedAt: null,
          },
          meta: { requestId: 'req_cart' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/orders']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Orders' })).toBeInTheDocument();
    expect(screen.getByText('Alice Customer')).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));
    expect(
      await screen.findByRole('heading', { name: /sign in to sappbite/i }),
    ).toBeInTheDocument();
  });

  it('validates registration fields and displays server login errors', async () => {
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
        jsonResponse(401, {
          success: false,
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
          meta: { requestId: 'req_2' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/register']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: /create your account/i });
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Bob' } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'bob@example.com' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'weak' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByText(/Password must be at least 8 characters\./i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('link', { name: /sign in/i })[0]!);
    await screen.findByRole('heading', { name: /sign in to sappbite/i });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'bob@example.com' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'WrongPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password.');
    });
  });

  it('performs single-flight silent refresh on concurrent 401 responses', async () => {
    setAccessToken('expired-jwt');
    let refreshCalls = 0;

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: {
                id: '65a000000000000000000010',
                name: 'Alice',
                email: 'alice@example.com',
                role: 'customer',
                isActive: true,
                createdAt: '2026-12-22T00:00:00.000Z',
                updatedAt: '2026-12-22T00:00:00.000Z',
              },
              accessToken: 'fresh-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_refresh' },
          }),
        );
      }

      const authHeader = (init?.headers as Record<string, string> | undefined)?.['Authorization'];
      if (authHeader === 'Bearer fresh-jwt') {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { ok: true },
            meta: { requestId: 'req_ok' },
          }),
        );
      }

      return Promise.resolve(
        jsonResponse(401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Expired' },
          meta: { requestId: 'req_401' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const [res1, res2] = await Promise.all([
      apiRequest<{ ok: boolean }>('/protected-1', { auth: true }),
      apiRequest<{ ok: boolean }>('/protected-2', { auth: true }),
    ]);

    expect(res1.ok).toBe(true);
    expect(res2.ok).toBe(true);
    expect(refreshCalls).toBe(1);
    expect(getAccessToken()).toBe('fresh-jwt');
  });

  it('does not let a stale initial refresh clobber a newer login session', async () => {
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
                id: '65a000000000000000000002',
                name: 'Race Winner',
                email: 'race@example.com',
                role: 'customer',
                isActive: true,
                createdAt: '2026-12-22T00:00:00.000Z',
                updatedAt: '2026-12-22T00:00:00.000Z',
              },
              accessToken: 'login-jwt-winner',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_login' },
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

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'race@example.com' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'Password123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText('Race Winner')).toBeInTheDocument();
    });
    expect(getAccessToken()).toBe('login-jwt-winner');

    // Now resolve the stale initial refresh with 401; it must NOT clobber the active session
    resolveInitialRefresh(
      jsonResponse(401, {
        success: false,
        error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session.' },
        meta: { requestId: 'req_stale' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByText('Race Winner')).toBeInTheDocument();
    });
    expect(getAccessToken()).toBe('login-jwt-winner');
  });

  it('starts a new refresh instead of reusing a stale-epoch in-flight refresh after setAccessToken', async () => {
    let resolveStale!: (value: Response) => void;
    const stalePromise = new Promise<Response>((resolve) => {
      resolveStale = resolve;
    });

    let refreshCount = 0;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/auth/refresh')) {
        refreshCount += 1;
        if (refreshCount === 1) {
          return stalePromise;
        }
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: {
                id: '65a000000000000000000003',
                name: 'Fresh User',
                email: 'fresh@example.com',
                role: 'customer',
                isActive: true,
                createdAt: '2026-12-22T00:00:00.000Z',
                updatedAt: '2026-12-22T00:00:00.000Z',
              },
              accessToken: 'fresh-after-epoch-change',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_fresh' },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    const firstRefresh = refreshAccessSession();
    setAccessToken('login-token');
    const secondRefresh = refreshAccessSession();

    resolveStale(
      jsonResponse(401, {
        success: false,
        error: { code: 'INVALID_REFRESH_TOKEN', message: 'Stale.' },
        meta: { requestId: 'req_stale' },
      }),
    );

    const [firstResult, secondResult] = await Promise.all([firstRefresh, secondRefresh]);
    expect(firstResult).toBeNull();
    expect(secondResult?.accessToken).toBe('fresh-after-epoch-change');
    expect(getAccessToken()).toBe('fresh-after-epoch-change');
    expect(refreshCount).toBe(2);
  });

  it('rejects malformed /auth/refresh user payloads via contract schema', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        jsonResponse(200, {
          success: true,
          data: {
            user: {},
            accessToken: 'bad-payload-token',
            expiresInSeconds: 900,
          },
          meta: { requestId: 'req_bad' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const session = await refreshAccessSession();
    expect(session).toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it('does not let an in-flight login resurrect a session after logout', async () => {
    let resolveLogin!: (value: Response) => void;
    const loginPromise = new Promise<Response>((resolve) => {
      resolveLogin = resolve;
    });

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(401, {
            success: false,
            error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session.' },
            meta: { requestId: 'req_init' },
          }),
        );
      }
      if (url.endsWith('/auth/login')) {
        return loginPromise;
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

    function RaceHarness() {
      const { status, login, logout } = useAuth();
      return (
        <div>
          <span data-testid="auth-status">{status}</span>
          <button
            type="button"
            onClick={() => void login({ email: 'race@example.com', password: 'Password123' })}
          >
            Trigger login
          </button>
          <button type="button" onClick={() => void logout()}>
            Trigger logout
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <RaceHarness />
        </AuthProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Trigger login' }));
    fireEvent.click(screen.getByRole('button', { name: 'Trigger logout' }));

    resolveLogin(
      jsonResponse(200, {
        success: true,
        data: {
          user: {
            id: '65a000000000000000000004',
            name: 'Cancelled Login',
            email: 'race@example.com',
            role: 'customer',
            isActive: true,
            createdAt: '2026-12-22T00:00:00.000Z',
            updatedAt: '2026-12-22T00:00:00.000Z',
          },
          accessToken: 'should-not-stick',
          expiresInSeconds: 900,
        },
        meta: { requestId: 'req_login' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    });
    expect(getAccessToken()).toBeNull();
  });

  it('ignores admin refresh sessions on storefront so SappBite Admin never appears in navbar', async () => {
    const fetchMock = vi.fn().mockImplementation((input: string | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: {
                id: '65a000000000000000000099',
                name: 'SappBite Admin',
                email: 'admin@example.local',
                role: 'admin',
                isActive: true,
                createdAt: '2026-12-22T00:00:00.000Z',
                updatedAt: '2026-12-22T00:00:00.000Z',
              },
              accessToken: 'admin-jwt-should-not-stick',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_refresh_admin' },
          }),
        );
      }
      if (url.includes('/foods')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [],
              page: 1,
              limit: 24,
              total: 0,
              totalPages: 1,
            },
            meta: { requestId: 'req_foods' },
          }),
        );
      }
      return Promise.resolve(
        jsonResponse(404, {
          success: false,
          error: { code: 'NOT_FOUND', message: 'Not found' },
          meta: { requestId: 'req_404' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('link', { name: /sign in/i })).toBeInTheDocument();
    });
    expect(screen.queryByText('SappBite Admin')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /admin console/i })).toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
  });

  it('rejects admin credentials on storefront login form', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(401, {
          success: false,
          error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session' },
          meta: { requestId: 'req_refresh' },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, {
          success: true,
          data: {
            user: {
              id: '65a000000000000000000099',
              name: 'SappBite Admin',
              email: 'admin@example.local',
              role: 'admin',
              isActive: true,
              createdAt: '2026-12-22T00:00:00.000Z',
              updatedAt: '2026-12-22T00:00:00.000Z',
            },
            accessToken: 'admin-jwt-rejected',
            expiresInSeconds: 900,
          },
          meta: { requestId: 'req_login_admin' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByRole('heading', { name: /sign in to sappbite/i });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'admin@example.local' },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: 'AdminPassword123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByText(/admin accounts cannot sign in to the storefront/i),
    ).toBeInTheDocument();
    expect(screen.queryByText('SappBite Admin')).not.toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
  });
});

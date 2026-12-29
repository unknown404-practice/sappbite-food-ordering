import { DEFAULT_PRICING_POLICY, type CartDto, type FoodDto } from '@sappbite/contracts';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { setAccessToken } from '../src/lib/api-client';
import { resolveStorefrontFoodImageSrc } from '../src/lib/food-assets';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const CUSTOMER_USER = {
  id: '65a000000000000000000010',
  name: 'Alice Customer',
  email: 'alice@example.com',
  role: 'customer' as const,
  isActive: true,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};

const SALAD_FOOD: FoodDto = {
  id: '65f0c1a9c4b0e12345678901',
  name: 'Greek Garden Salad',
  slug: 'greek-garden-salad',
  description: 'Crisp cucumber, cherry tomatoes, Kalamata olives, feta, and lemon-oregano.',
  pricePaise: 21900,
  category: 'Salad',
  imageKey: 'salad-greek-garden',
  isAvailable: true,
  isActive: true,
  createdAt: '2026-12-23T00:00:00.000Z',
  updatedAt: '2026-12-23T00:00:00.000Z',
};

const UNAVAILABLE_PASTA: FoodDto = {
  id: '65f0c1a9c4b0e12345678902',
  name: 'Truffle Fettuccine',
  slug: 'truffle-fettuccine',
  description: 'Silky ribbon pasta tossed with roasted mushroom cream and black truffle oil.',
  pricePaise: 32900,
  category: 'Pasta',
  imageKey: 'pasta-truffle-fettuccine',
  isAvailable: false,
  isActive: true,
  createdAt: '2026-12-23T00:00:00.000Z',
  updatedAt: '2026-12-23T00:00:00.000Z',
};

function makeCartDto(quantity: number): CartDto {
  if (quantity <= 0) {
    return {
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
      pricingPolicy: DEFAULT_PRICING_POLICY,
      updatedAt: '2026-12-24T00:00:00.000Z',
    };
  }
  const subtotal = SALAD_FOOD.pricePaise * quantity;
  const tax = Math.round((subtotal * DEFAULT_PRICING_POLICY.taxRateBps) / 10_000);
  const delivery = DEFAULT_PRICING_POLICY.deliveryFeePaise;
  return {
    items: [
      {
        foodId: SALAD_FOOD.id,
        name: SALAD_FOOD.name,
        slug: SALAD_FOOD.slug,
        category: SALAD_FOOD.category,
        imageKey: SALAD_FOOD.imageKey,
        unitPricePaise: SALAD_FOOD.pricePaise,
        quantity,
        lineTotalPaise: subtotal,
        isAvailable: true,
      },
    ],
    itemCount: quantity,
    distinctItemCount: 1,
    hasUnavailableItems: false,
    notices: [],
    pricing: {
      subtotalPaise: subtotal,
      deliveryFeePaise: delivery,
      taxPaise: tax,
      discountPaise: 0,
      totalPaise: subtotal + delivery + tax,
      currency: 'INR',
    },
    pricingPolicy: DEFAULT_PRICING_POLICY,
    updatedAt: '2026-12-24T00:00:00.000Z',
  };
}

describe('Storefront Menu Discovery & Cart Experience', () => {
  beforeEach(() => {
    setAccessToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves seeded imageKeys to local assets and uploaded imageKeys to API uploads', () => {
    expect(
      resolveStorefrontFoodImageSrc('salad-greek-garden', 'http://localhost:4001/api/v1'),
    ).toBe('/assets/foods/salad-greek-garden.webp');
    expect(resolveStorefrontFoodImageSrc('food-123.webp', 'http://localhost:4001/api/v1')).toBe(
      'http://localhost:4001/api/v1/uploads/foods/food-123.webp',
    );
    expect(resolveStorefrontFoodImageSrc('../evil.webp', 'http://localhost:4001/api/v1')).toBe('');
  });

  it('supports menu filtering, search, pagination, quick-view, and disabled unavailable items', async () => {
    const requestedUrls: string[] = [];
    let failNextFoods = false;

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      requestedUrls.push(url);

      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(401, {
            success: false,
            error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session.' },
            meta: { requestId: 'req_init' },
          }),
        );
      }

      if (url.includes('/foods?')) {
        if (failNextFoods) {
          failNextFoods = false;
          return Promise.resolve(
            jsonResponse(500, {
              success: false,
              error: { code: 'INTERNAL_SERVER_ERROR', message: 'Database hiccup.' },
              meta: { requestId: 'req_err' },
            }),
          );
        }

        const parsed = new URL(url);
        const search = parsed.searchParams.get('search');
        const category = parsed.searchParams.get('category');
        const page = Number(parsed.searchParams.get('page') ?? '1');

        if (search === 'nonexistent') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                items: [],
                pagination: {
                  page: 1,
                  pageSize: 12,
                  totalItems: 0,
                  totalPages: 0,
                  hasNextPage: false,
                  hasPreviousPage: false,
                },
              },
              meta: { requestId: 'req_empty' },
            }),
          );
        }

        if (category === 'Pasta') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                items: [UNAVAILABLE_PASTA],
                pagination: {
                  page: 1,
                  pageSize: 12,
                  totalItems: 1,
                  totalPages: 1,
                  hasNextPage: false,
                  hasPreviousPage: false,
                },
              },
              meta: { requestId: 'req_pasta' },
            }),
          );
        }

        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: page === 1 ? [SALAD_FOOD] : [UNAVAILABLE_PASTA],
              pagination: {
                page,
                pageSize: 12,
                totalItems: 2,
                totalPages: 2,
                hasNextPage: page === 1,
                hasPreviousPage: page > 1,
              },
            },
            meta: { requestId: 'req_foods' },
          }),
        );
      }

      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Greek Garden Salad')).toBeInTheDocument();
    expect(screen.getByText('₹219.00')).toBeInTheDocument();

    // Load more pagination
    fireEvent.click(screen.getByRole('button', { name: /load more dishes/i }));
    expect(await screen.findByText('Truffle Fettuccine')).toBeInTheDocument();

    // Quick view dialog
    fireEvent.click(screen.getByRole('button', { name: /view details for greek garden salad/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /close dialog/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Filter by Pasta -> unavailable item has disabled button
    fireEvent.click(screen.getByRole('button', { name: 'Pasta' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Unavailable' })).toBeDisabled();
    });

    // Search with empty result -> EmptyState + Reset
    fireEvent.change(screen.getByLabelText(/search dishes/i), {
      target: { value: 'nonexistent' },
    });
    fireEvent.submit(screen.getByRole('search'));
    expect(await screen.findByText(/no dishes match your filters/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reset all filters/i }));
    expect(await screen.findByText('Greek Garden Salad')).toBeInTheDocument();
  });

  it('adds items to cart, updates header count, manages quantities, and clears cart', async () => {
    let cartQty = 0;

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';

      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: CUSTOMER_USER,
              accessToken: 'customer-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_auth' },
          }),
        );
      }

      if (url.includes('/foods?')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD],
              pagination: {
                page: 1,
                pageSize: 12,
                totalItems: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_foods' },
          }),
        );
      }

      if (url.endsWith('/cart') && method === 'GET') {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: makeCartDto(cartQty),
            meta: { requestId: 'req_cart_get' },
          }),
        );
      }

      if (url.endsWith('/cart/items') && method === 'POST') {
        cartQty += 1;
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: makeCartDto(cartQty),
            meta: { requestId: 'req_cart_add' },
          }),
        );
      }

      if (url.includes('/cart/items/') && method === 'PATCH') {
        const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
          quantity: number;
        };
        cartQty = body.quantity;
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: makeCartDto(cartQty),
            meta: { requestId: 'req_cart_patch' },
          }),
        );
      }

      if (url.endsWith('/cart') && method === 'DELETE') {
        cartQty = 0;
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: makeCartDto(0),
            meta: { requestId: 'req_cart_clear' },
          }),
        );
      }

      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Greek Garden Salad')).toBeInTheDocument();

    // Add to cart
    fireEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('1 items in cart')).toBeInTheDocument();
    });

    // Navigate to Cart page
    fireEvent.click(screen.getAllByRole('link', { name: /cart/i })[0]!);
    expect(await screen.findByRole('heading', { name: 'Cart (1)' })).toBeInTheDocument();

    // Increment quantity to 2
    fireEvent.click(
      screen.getByRole('button', { name: /increase quantity of greek garden salad/i }),
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Cart (2)' })).toBeInTheDocument();
    });
    expect(screen.getAllByText('₹40.00').length).toBeGreaterThanOrEqual(1); // Delivery fee
    expect(screen.getByText('₹21.90')).toBeInTheDocument(); // 5% GST of 438.00
    expect(screen.getByText('₹499.90')).toBeInTheDocument(); // Total

    // Clear cart -> EmptyState with Browse menu link
    fireEvent.click(screen.getByRole('button', { name: /clear cart/i }));
    expect(await screen.findByText(/your cart is empty/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /browse menu/i })[0]!).toHaveAttribute(
      'href',
      '/menu',
    );
  });

  it('prevents a stale GET /cart response from overwriting a newer cart mutation', async () => {
    let resolveStaleGet!: (value: Response) => void;
    const staleGetPromise = new Promise<Response>((resolve) => {
      resolveStaleGet = resolve;
    });
    let getCount = 0;

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';

      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: CUSTOMER_USER,
              accessToken: 'customer-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_auth' },
          }),
        );
      }

      if (url.includes('/foods?')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD],
              pagination: {
                page: 1,
                pageSize: 12,
                totalItems: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_foods' },
          }),
        );
      }

      if (url.endsWith('/cart') && method === 'GET') {
        getCount += 1;
        if (getCount === 1) {
          return staleGetPromise;
        }
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: makeCartDto(1),
            meta: { requestId: 'req_cart_get_2' },
          }),
        );
      }

      if (url.endsWith('/cart/items') && method === 'POST') {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: makeCartDto(1),
            meta: { requestId: 'req_cart_add' },
          }),
        );
      }

      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Greek Garden Salad')).toBeInTheDocument();

    // User adds item while initial GET /cart is still pending
    fireEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('1 items in cart')).toBeInTheDocument();
    });

    // Now resolve the older GET /cart with 0 items; count MUST remain 1
    resolveStaleGet(
      jsonResponse(200, {
        success: true,
        data: makeCartDto(0),
        meta: { requestId: 'req_cart_stale' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByLabelText('1 items in cart')).toBeInTheDocument();
    });
  });

  it('renders HomePage featured dishes and retries on API error', async () => {
    let shouldFail = true;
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
      if (url.includes('/foods?')) {
        if (shouldFail) {
          shouldFail = false;
          return Promise.resolve(
            jsonResponse(503, {
              success: false,
              error: { code: 'SERVICE_UNAVAILABLE', message: 'Catalog temporarily unavailable.' },
              meta: { requestId: 'req_err' },
            }),
          );
        }
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD],
              pagination: {
                page: 1,
                pageSize: 6,
                totalItems: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_ok' },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/catalog temporarily unavailable/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('Greek Garden Salad')).toBeInTheDocument();
  });

  it('serializes concurrent cart mutations across different items and clearCart without dropping updates', async () => {
    const SECOND_FOOD: FoodDto = {
      ...SALAD_FOOD,
      id: '65f0c1a9c4b0e12345678903',
      name: 'Smoky Paneer Roll',
      slug: 'smoky-paneer-roll',
      category: 'Rolls',
      imageKey: 'rolls-smoky-paneer',
    };

    const serverQuantities = new Map<string, number>();

    const buildServerCart = (): CartDto => {
      const items = [];
      let itemCount = 0;
      let subtotal = 0;
      for (const food of [SALAD_FOOD, SECOND_FOOD]) {
        const qty = serverQuantities.get(food.id) ?? 0;
        if (qty > 0) {
          const lineTotal = food.pricePaise * qty;
          itemCount += qty;
          subtotal += lineTotal;
          items.push({
            foodId: food.id,
            name: food.name,
            slug: food.slug,
            category: food.category,
            imageKey: food.imageKey,
            unitPricePaise: food.pricePaise,
            quantity: qty,
            lineTotalPaise: lineTotal,
            isAvailable: true,
          });
        }
      }
      const tax = Math.round((subtotal * DEFAULT_PRICING_POLICY.taxRateBps) / 10_000);
      const delivery = subtotal > 0 ? DEFAULT_PRICING_POLICY.deliveryFeePaise : 0;
      return {
        items,
        itemCount,
        distinctItemCount: items.length,
        hasUnavailableItems: false,
        notices: [],
        pricing: {
          subtotalPaise: subtotal,
          deliveryFeePaise: delivery,
          taxPaise: tax,
          discountPaise: 0,
          totalPaise: subtotal + delivery + tax,
          currency: 'INR',
        },
        pricingPolicy: DEFAULT_PRICING_POLICY,
        updatedAt: '2026-12-24T00:00:00.000Z',
      };
    };

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? 'GET';

      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: CUSTOMER_USER,
              accessToken: 'customer-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_auth' },
          }),
        );
      }

      if (url.includes('/foods?')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD, SECOND_FOOD],
              pagination: {
                page: 1,
                pageSize: 12,
                totalItems: 2,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_foods' },
          }),
        );
      }

      if (url.endsWith('/cart') && method === 'GET') {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: buildServerCart(),
            meta: { requestId: 'req_cart_get' },
          }),
        );
      }

      if (url.endsWith('/cart/items') && method === 'POST') {
        const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
          foodId: string;
          quantity: number;
        };
        serverQuantities.set(body.foodId, (serverQuantities.get(body.foodId) ?? 0) + body.quantity);
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: buildServerCart(),
            meta: { requestId: 'req_cart_add' },
          }),
        );
      }

      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Greek Garden Salad')).toBeInTheDocument();
    expect(screen.getByText('Smoky Paneer Roll')).toBeInTheDocument();

    // Click Add to cart on both dishes back-to-back without awaiting between clicks
    const addButtons = screen.getAllByRole('button', { name: /add to cart/i });
    fireEvent.click(addButtons[0]!);
    fireEvent.click(addButtons[1]!);

    await waitFor(() => {
      expect(screen.getByLabelText('2 items in cart')).toBeInTheDocument();
    });
  });

  it('scopes cart state strictly to the active customer across logout and login', async () => {
    const CUSTOMER_B = {
      ...CUSTOMER_USER,
      id: '65a000000000000000000099',
      name: 'Bob Customer',
      email: 'bob@example.com',
    };

    let resolveBobCart!: (value: Response) => void;
    const bobCartPromise = new Promise<Response>((resolve) => {
      resolveBobCart = resolve;
    });

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const authHeader = (init?.headers as Record<string, string> | undefined)?.['Authorization'];

      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: CUSTOMER_USER,
              accessToken: 'alice-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_auth_a' },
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

      if (url.endsWith('/auth/login')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: CUSTOMER_B,
              accessToken: 'bob-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_login_b' },
          }),
        );
      }

      if (url.includes('/foods?')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD],
              pagination: {
                page: 1,
                pageSize: 12,
                totalItems: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_foods' },
          }),
        );
      }

      if (url.endsWith('/cart')) {
        if (authHeader === 'Bearer alice-jwt') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: makeCartDto(3),
              meta: { requestId: 'req_cart_alice' },
            }),
          );
        }
        return bobCartPromise;
      }

      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );

    // Alice's cart count (3) loads
    await waitFor(() => {
      expect(screen.getByLabelText('3 items in cart')).toBeInTheDocument();
    });

    // Alice logs out -> count resets to 0
    fireEvent.click(screen.getByRole('button', { name: /sign out/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('0 items in cart')).toBeInTheDocument();
    });

    // Bob logs in while Bob's GET /cart is still pending -> must NOT see Alice's 3 items
    fireEvent.click(screen.getByRole('link', { name: /sign in/i }));
    await screen.findByRole('heading', { name: /sign in to sappbite/i });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'bob@example.com' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'Password123' } });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(screen.getByText('Bob Customer')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('0 items in cart')).toBeInTheDocument();

    resolveBobCart(
      jsonResponse(200, {
        success: true,
        data: makeCartDto(1),
        meta: { requestId: 'req_cart_bob' },
      }),
    );

    await waitFor(() => {
      expect(screen.getByLabelText('1 items in cart')).toBeInTheDocument();
    });
  });

  it('preserves menu filter URL on login redirect and keeps HomePage quick-view open on error', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(401, {
            success: false,
            error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session' },
            meta: { requestId: 'req_ref_none' },
          }),
        );
      }

      if (url.endsWith('/auth/login') && method === 'POST') {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { user: CUSTOMER_USER, accessToken: 'tok_redirect', expiresInSeconds: 900 },
            meta: { requestId: 'req_login_redir' },
          }),
        );
      }

      if (url.includes('/foods')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD],
              pagination: {
                page: 1,
                pageSize: 12,
                totalItems: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_foods_redir' },
          }),
        );
      }

      if (url.endsWith('/cart') && method === 'GET') {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: makeCartDto(0),
            meta: { requestId: 'req_cart_redir' },
          }),
        );
      }

      if (url.endsWith('/cart/items') && method === 'POST') {
        return Promise.resolve(
          jsonResponse(409, {
            success: false,
            error: { code: 'FOOD_UNAVAILABLE', message: 'Kitchen just sold out.' },
            meta: { requestId: 'req_add_fail' },
          }),
        );
      }

      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/menu?category=Salad']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByText('Greek Garden Salad');
    fireEvent.click(screen.getByRole('button', { name: /add to cart/i }));

    // Redirected to login; signing in must return to /menu?category=Salad (not /)
    await screen.findByRole('heading', { name: /sign in to sappbite/i });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'alice@example.com' } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: 'Password123' } });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    await screen.findByRole('heading', { name: /^menu$/i });
    expect(screen.getByRole('button', { name: 'Salad' })).toHaveClass('filter-pill-active');

    // Navigate to Home, open Quick View, and verify failed Add to Cart keeps dialog open
    fireEvent.click(screen.getByRole('link', { name: /^home$/i }));
    await screen.findByRole('heading', { name: /honest kitchen craft/i });
    fireEvent.click(screen.getByRole('button', { name: /view details for greek garden salad/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();

    const addButtons = screen.getAllByRole('button', { name: /add to cart/i });
    fireEvent.click(addButtons[addButtons.length - 1]!);

    await screen.findByText('Kitchen just sold out.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('does not get stuck loading when clicking the already-active filter pill or re-submitting the same search', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(401, {
            success: false,
            error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session' },
            meta: { requestId: 'req_ref_none' },
          }),
        );
      }
      if (url.includes('/foods')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD],
              pagination: {
                page: 1,
                pageSize: 12,
                totalItems: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_foods_same' },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByText('Greek Garden Salad');

    // Click already-active "All" pill — must not enter permanent skeleton loading
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByText('Greek Garden Salad')).toBeInTheDocument();
    expect(screen.queryByLabelText('Loading menu')).not.toBeInTheDocument();

    // Submit search with empty/unchanged term — must not enter permanent skeleton loading
    fireEvent.submit(screen.getByRole('search'));
    expect(screen.getByText('Greek Garden Salad')).toBeInTheDocument();
    expect(screen.queryByLabelText('Loading menu')).not.toBeInTheDocument();
  });

  it('preserves focus inside Quick View Dialog across parent re-renders and traps Shift+Tab from panel', async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(jsonResponse(401, { success: false }));
      }
      if (url.includes('/foods?')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD],
              pagination: {
                page: 1,
                pageSize: 12,
                totalItems: 1,
                totalPages: 1,
                hasNextPage: false,
                hasPreviousPage: false,
              },
            },
            meta: { requestId: 'req_foods_dialog' },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <App />
      </MemoryRouter>,
    );

    const trigger = await screen.findByRole('button', {
      name: /view details for greek garden salad/i,
    });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog');
    const increaseBtn = screen.getByRole('button', { name: /increase quantity/i });
    increaseBtn.focus();
    expect(document.activeElement).toBe(increaseBtn);

    // Clicking + re-renders MenuPage with a new inline onClose prop; focus must stay on increaseBtn
    fireEvent.click(increaseBtn);
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(document.activeElement).toBe(increaseBtn);

    // Focusing dialog panel and pressing Shift+Tab must wrap to last focusable inside dialog
    dialog.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(dialog);

    // Escape closes dialog and restores focus to original trigger
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(trigger);
  });

  it('BUG-12 & BUG-13: allows QuickView qty past 10 up to 50 and deduplicates overlapping Load More items', async () => {
    const SECOND_FOOD: FoodDto = {
      ...SALAD_FOOD,
      id: '65f0c1a9c4b0e12345678905',
      name: 'Herb Roasted Bowl',
      slug: 'herb-roasted-bowl',
    };

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/auth/refresh')) {
        return Promise.resolve(jsonResponse(401, { success: false }));
      }
      if (url.includes('/foods?')) {
        const parsed = new URL(url, 'http://localhost');
        const page = Number(parsed.searchParams.get('page') ?? '1');
        if (page === 1) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                items: [SALAD_FOOD],
                pagination: {
                  page: 1,
                  pageSize: 1,
                  totalItems: 2,
                  totalPages: 2,
                  hasNextPage: true,
                  hasPreviousPage: false,
                },
              },
              meta: { requestId: 'req_p1' },
            }),
          );
        }
        // Page 2 overlaps SALAD_FOOD and adds SECOND_FOOD
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              items: [SALAD_FOOD, SECOND_FOOD],
              pagination: {
                page: 2,
                pageSize: 1,
                totalItems: 2,
                totalPages: 2,
                hasNextPage: false,
                hasPreviousPage: true,
              },
            },
            meta: { requestId: 'req_p2' },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/menu']}>
        <App />
      </MemoryRouter>,
    );

    await screen.findByText('Greek Garden Salad');
    fireEvent.click(screen.getByRole('button', { name: /load more dishes/i }));
    await screen.findByText('Herb Roasted Bowl');
    // Overlapping SALAD_FOOD must be deduplicated
    expect(screen.getAllByText('Greek Garden Salad')).toHaveLength(1);

    // QuickView qty can increment past 10 up to 50
    fireEvent.click(screen.getByRole('button', { name: /view details for greek garden salad/i }));
    const dialog = await screen.findByRole('dialog');
    const increaseBtn = within(dialog).getByRole('button', { name: /increase quantity/i });
    for (let i = 1; i < 12; i += 1) {
      fireEvent.click(increaseBtn);
    }
    expect(within(dialog).getByText('12')).toBeInTheDocument();
    expect(increaseBtn).not.toBeDisabled();
  });
});

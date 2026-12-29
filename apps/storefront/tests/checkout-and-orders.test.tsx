import {
  DEFAULT_PRICING_POLICY,
  SIMULATION_NOTICE,
  type CartDto,
  type OrderDto,
  type OrderListData,
} from '@sappbite/contracts';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { AuthProvider } from '../src/features/auth/AuthContext';
import { useAuth } from '../src/features/auth/auth-context';
import { setAccessToken } from '../src/lib/api-client';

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
  phone: '+91 98765 43210',
  role: 'customer' as const,
  isActive: true,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};

const POPULATED_CART: CartDto = {
  items: [
    {
      foodId: '65f0c1a9c4b0e12345678901',
      name: 'Greek Garden Salad',
      slug: 'greek-garden-salad',
      category: 'Salad',
      imageKey: 'salad-greek-garden',
      unitPricePaise: 21900,
      quantity: 2,
      lineTotalPaise: 43800,
      isAvailable: true,
    },
  ],
  itemCount: 2,
  distinctItemCount: 1,
  hasUnavailableItems: false,
  notices: [],
  pricing: {
    subtotalPaise: 43800,
    deliveryFeePaise: DEFAULT_PRICING_POLICY.deliveryFeePaise,
    taxPaise: 2190,
    discountPaise: 0,
    totalPaise: 49990,
    currency: 'INR',
  },
  pricingPolicy: DEFAULT_PRICING_POLICY,
  updatedAt: '2026-12-24T00:00:00.000Z',
};

const EMPTY_CART: CartDto = {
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
  updatedAt: '2026-12-24T00:05:00.000Z',
};

const SAMPLE_ORDER: OrderDto = {
  id: '65f0c1a9c4b0e12345678999',
  orderNumber: 'SB-20261224-ABCD1234',
  userId: CUSTOMER_USER.id,
  items: [
    {
      foodId: '65f0c1a9c4b0e12345678901',
      name: 'Greek Garden Salad',
      imageKey: 'salad-greek-garden',
      unitPricePaise: 21900,
      quantity: 2,
      lineTotalPaise: 43800,
    },
  ],
  deliveryAddress: {
    recipientName: 'Alice Customer',
    email: 'alice@example.com',
    phone: '+91 98765 43210',
    addressLine1: '42 MG Road, Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    instructions: 'Ring bell twice',
  },
  pricing: {
    subtotalPaise: 43800,
    deliveryFeePaise: 4000,
    taxPaise: 2190,
    discountPaise: 0,
    totalPaise: 49990,
    currency: 'INR',
  },
  currency: 'INR',
  orderStatus: 'PENDING_PAYMENT',
  paymentStatus: 'NOT_STARTED',
  isPaymentSimulated: true,
  paymentNotice: SIMULATION_NOTICE,
  statusHistory: [
    {
      toStatus: 'PENDING_PAYMENT',
      actorRole: 'customer',
      actorId: CUSTOMER_USER.id,
      reason: 'Order created awaiting simulated payment',
      changedAt: '2026-12-24T10:00:00.000Z',
    },
  ],
  createdAt: '2026-12-24T10:00:00.000Z',
  updatedAt: '2026-12-24T10:00:00.000Z',
};

describe('Storefront Checkout Delivery Form & Order History UI', () => {
  beforeEach(() => {
    setAccessToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setAccessToken(null);
  });

  it('navigates from CartPage to CheckoutPage, validates delivery form, submits with Idempotency-Key, and renders OrderDetailPage', async () => {
    let cart = POPULATED_CART;
    let capturedIdempotencyKey: string | null = null;

    const fetchMock = vi
      .fn()
      .mockImplementation((input: string | URL | Request, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? 'GET';

        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: { user: CUSTOMER_USER, accessToken: 'jwt-1', expiresInSeconds: 900 },
              meta: { requestId: 'req_ref' },
            }),
          );
        }

        if (url.endsWith('/cart')) {
          return Promise.resolve(
            jsonResponse(200, { success: true, data: cart, meta: { requestId: 'req_cart' } }),
          );
        }

        if (url.endsWith('/orders') && method === 'POST') {
          const headers = new Headers(init?.headers);
          capturedIdempotencyKey = headers.get('Idempotency-Key');
          cart = EMPTY_CART;
          return Promise.resolve(
            jsonResponse(201, {
              success: true,
              data: SAMPLE_ORDER,
              meta: { requestId: 'req_post_ord' },
            }),
          );
        }

        if (url.endsWith(`/orders/${SAMPLE_ORDER.id}/payment-history`)) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                orderId: SAMPLE_ORDER.id,
                orderNumber: SAMPLE_ORDER.orderNumber,
                orderStatus: SAMPLE_ORDER.orderStatus,
                paymentStatus: SAMPLE_ORDER.paymentStatus,
                isPaymentSimulated: true,
                paymentNotice: SIMULATION_NOTICE,
                attempts: [],
                events: [],
              },
              meta: { requestId: 'req_hist' },
            }),
          );
        }

        if (url.endsWith(`/orders/${SAMPLE_ORDER.id}`)) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: SAMPLE_ORDER,
              meta: { requestId: 'req_get_ord' },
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
      <MemoryRouter initialEntries={['/cart']}>
        <App />
      </MemoryRouter>,
    );

    const checkoutLink = await screen.findByRole('link', { name: /proceed to checkout/i });
    fireEvent.click(checkoutLink);

    expect(await screen.findByRole('heading', { name: /delivery details/i })).toBeInTheDocument();

    // Submit with invalid/empty address to trigger client-side validation errors
    fireEvent.change(screen.getByLabelText(/phone number/i), { target: { value: '0000000000' } });
    fireEvent.click(screen.getByRole('button', { name: /place pending order/i }));

    expect(
      await screen.findByText(/please correct the highlighted delivery details/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/valid international phone number/i)).toBeInTheDocument();

    // Fill valid delivery details and submit
    fireEvent.change(screen.getByLabelText(/phone number/i), {
      target: { value: '+91 98765 43210' },
    });
    fireEvent.change(screen.getByLabelText(/postal code/i), { target: { value: '560038' } });
    fireEvent.change(screen.getByLabelText(/address line 1/i), {
      target: { value: '42 MG Road, Indiranagar' },
    });
    fireEvent.change(screen.getByLabelText(/city \/ locality/i), {
      target: { value: 'Bengaluru' },
    });
    fireEvent.change(screen.getByLabelText(/^state$/i), { target: { value: 'Karnataka' } });
    fireEvent.change(screen.getByLabelText(/delivery instructions/i), {
      target: { value: 'Ring bell twice' },
    });

    fireEvent.click(screen.getByRole('button', { name: /place pending order/i }));

    expect(
      await screen.findByRole('heading', {
        name: new RegExp(`Payment for ${SAMPLE_ORDER.orderNumber}`, 'i'),
      }),
    ).toBeInTheDocument();
    expect(capturedIdempotencyKey).not.toBeNull();
    expect(screen.queryByText(SIMULATION_NOTICE)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /view order details/i }));

    expect(
      await screen.findByRole('heading', { name: SAMPLE_ORDER.orderNumber }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/pending payment/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/^Not started$/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/SIMULATION ONLY — NO REAL PAYMENT IS PROCESSED/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/order created awaiting payment/i)).toBeInTheDocument();
    expect(screen.getByText(/42 MG Road, Indiranagar/i)).toBeInTheDocument();
  });

  it('displays order history list and distinct simulated-cancelled order detail notice', async () => {
    const cancelledAttemptOrder: OrderDto = {
      ...SAMPLE_ORDER,
      paymentStatus: 'SIMULATED_CANCELLED',
      orderStatus: 'PENDING_PAYMENT',
    };
    const listData: OrderListData = {
      items: [cancelledAttemptOrder],
      pagination: {
        page: 1,
        pageSize: 10,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    };

    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { user: CUSTOMER_USER, accessToken: 'jwt-2', expiresInSeconds: 900 },
            meta: { requestId: 'req_ref' },
          }),
        );
      }
      if (url.endsWith('/cart')) {
        return Promise.resolve(
          jsonResponse(200, { success: true, data: EMPTY_CART, meta: { requestId: 'req_cart' } }),
        );
      }
      if (url.includes(`/orders/${cancelledAttemptOrder.id}`)) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: cancelledAttemptOrder,
            meta: { requestId: 'req_ord_detail' },
          }),
        );
      }
      if (url.includes('/orders')) {
        return Promise.resolve(
          jsonResponse(200, { success: true, data: listData, meta: { requestId: 'req_ord_list' } }),
        );
      }
      return Promise.resolve(jsonResponse(404, { success: false }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/orders']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText(cancelledAttemptOrder.orderNumber)).toBeInTheDocument();
    expect(screen.getAllByText(/^Cancelled$/i).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('link', { name: /view details/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: cancelledAttemptOrder.orderNumber }),
      ).toBeInTheDocument();
    });
    expect(screen.getByText(/the latest payment attempt was cancelled\./i)).toBeInTheDocument();
  });

  it('refreshes cart state on CheckoutPage when server rejects with 409 FOOD_UNAVAILABLE', async () => {
    let cart = POPULATED_CART;

    const fetchMock = vi
      .fn()
      .mockImplementation((input: string | URL | Request, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? 'GET';

        if (url.includes('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: { user: CUSTOMER_USER, accessToken: 'jwt-3', expiresInSeconds: 900 },
              meta: { requestId: 'req_ref' },
            }),
          );
        }

        if (url.endsWith('/cart')) {
          return Promise.resolve(
            jsonResponse(200, { success: true, data: cart, meta: { requestId: 'req_cart' } }),
          );
        }

        if (url.endsWith('/orders') && method === 'POST') {
          cart = {
            ...POPULATED_CART,
            hasUnavailableItems: true,
            items: [{ ...POPULATED_CART.items[0]!, isAvailable: false }],
          };
          return Promise.resolve(
            jsonResponse(409, {
              success: false,
              error: {
                code: 'FOOD_UNAVAILABLE',
                message: 'Greek Garden Salad is currently unavailable.',
              },
              meta: { requestId: 'req_409' },
            }),
          );
        }

        return Promise.resolve(jsonResponse(404, { success: false }));
      });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /delivery details/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/postal code/i), { target: { value: '560038' } });
    fireEvent.change(screen.getByLabelText(/address line 1/i), {
      target: { value: '42 MG Road, Indiranagar' },
    });
    fireEvent.change(screen.getByLabelText(/city \/ locality/i), {
      target: { value: 'Bengaluru' },
    });
    fireEvent.change(screen.getByLabelText(/^state$/i), { target: { value: 'Karnataka' } });

    fireEvent.click(screen.getByRole('button', { name: /place pending order/i }));

    expect(
      await screen.findByText(/greek garden salad is currently unavailable\./i),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/one or more items in your cart are currently unavailable\./i),
    ).toBeInTheDocument();
  });

  it('BUG-24: OrderDetailPage Refresh status button re-fetches updated order status', async () => {
    let orderFetchCount = 0;
    const confirmedOrder: OrderDto = {
      ...SAMPLE_ORDER,
      orderStatus: 'CONFIRMED',
      paymentStatus: 'SIMULATED_SUCCEEDED',
    };
    const preparingOrder: OrderDto = {
      ...confirmedOrder,
      orderStatus: 'PREPARING',
    };

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { user: CUSTOMER_USER, accessToken: 'jwt-refresh-btn', expiresInSeconds: 900 },
            meta: { requestId: 'req_ref' },
          }),
        );
      }
      if (url.endsWith('/cart')) {
        return Promise.resolve(
          jsonResponse(200, { success: true, data: EMPTY_CART, meta: { requestId: 'req_cart' } }),
        );
      }
      if (url.includes(`/orders/${confirmedOrder.id}`)) {
        orderFetchCount += 1;
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: orderFetchCount === 1 ? confirmedOrder : preparingOrder,
            meta: { requestId: `req_ord_${orderFetchCount}` },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, { success: false }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={[`/orders/${confirmedOrder.id}`]}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Confirmed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /refresh status/i }));
    expect(await screen.findByText('Preparing')).toBeInTheDocument();
  });

  it('BUG-06: revokes newly issued session when logout is called during in-flight login', async () => {
    let resolveLogin!: (value: Response) => void;
    let logoutCalls = 0;

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(401, {
            success: false,
            error: { code: 'INVALID_REFRESH_TOKEN', message: 'No session' },
            meta: { requestId: 'req_ref' },
          }),
        );
      }
      if (url.endsWith('/auth/login') && method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveLogin = resolve;
        });
      }
      if (url.endsWith('/auth/logout') && method === 'POST') {
        logoutCalls += 1;
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { loggedOut: true },
            meta: { requestId: 'req_logout' },
          }),
        );
      }
      return Promise.resolve(jsonResponse(404, { success: false }));
    });
    vi.stubGlobal('fetch', fetchMock);

    let authHandle: ReturnType<typeof useAuth> | null = null;
    function Probe() {
      authHandle = useAuth();
      return null;
    }

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => expect(authHandle?.status).toBe('unauthenticated'));

    const loginPromise = authHandle!.login({ email: 'alice@example.com', password: 'Password123' });
    await waitFor(() => expect(resolveLogin).toBeDefined());

    // Logout while login is still in-flight
    await authHandle!.logout();
    expect(logoutCalls).toBe(1);

    // Resolve the delayed login response -> must call /auth/logout again to revoke orphan cookie
    resolveLogin(
      jsonResponse(200, {
        success: true,
        data: { user: CUSTOMER_USER, accessToken: 'orphan-jwt', expiresInSeconds: 900 },
        meta: { requestId: 'req_login' },
      }),
    );
    await loginPromise;
    expect(logoutCalls).toBe(2);
    expect(authHandle!.status).toBe('unauthenticated');
  });
});

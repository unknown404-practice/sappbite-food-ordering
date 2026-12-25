import {
  SIMULATION_NOTICE,
  SIMULATION_PROVIDER,
  type OrderDto,
  type OrderPaymentHistoryData,
  type PaymentAttemptDto,
  type PaymentMethod,
  type PaymentScenario,
  type PaymentStatus,
} from '@sappbite/contracts';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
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

const BASE_ORDER: OrderDto = {
  id: '65f0c1a9c4b0e12345678999',
  orderNumber: 'SB-20261225-SIM0001',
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
      changedAt: '2026-12-25T10:00:00.000Z',
    },
  ],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

function mapScenarioToStatus(scenario: PaymentScenario): PaymentStatus {
  switch (scenario) {
    case 'APPROVE':
      return 'SIMULATED_SUCCEEDED';
    case 'DECLINE':
      return 'SIMULATED_FAILED';
    case 'CANCEL':
      return 'SIMULATED_CANCELLED';
    case 'TIMEOUT':
      return 'SIMULATED_TIMEOUT';
    case 'PROCESSING':
      return 'SIMULATED_PROCESSING';
  }
}

describe('Storefront Simulated Payment UI', () => {
  beforeEach(() => {
    setAccessToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setAccessToken(null);
  });

  it('displays disclosure, demo methods without credential inputs, and handles DECLINE -> retry -> APPROVE', async () => {
    let currentOrder: OrderDto = { ...BASE_ORDER };
    const attempts: PaymentAttemptDto[] = [];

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

        if (url.endsWith(`/orders/${BASE_ORDER.id}/payment-history`)) {
          const history: OrderPaymentHistoryData = {
            orderId: currentOrder.id,
            orderNumber: currentOrder.orderNumber,
            orderStatus: currentOrder.orderStatus,
            paymentStatus: currentOrder.paymentStatus,
            isPaymentSimulated: true,
            paymentNotice: SIMULATION_NOTICE,
            attempts,
            events: [],
          };
          return Promise.resolve(
            jsonResponse(200, { success: true, data: history, meta: { requestId: 'req_hist' } }),
          );
        }

        if (url.endsWith(`/orders/${BASE_ORDER.id}`)) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: currentOrder,
              meta: { requestId: 'req_ord' },
            }),
          );
        }

        if (url.endsWith('/payments/simulations') && method === 'POST') {
          const payload = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
            orderId: string;
            method: PaymentMethod;
            scenario: PaymentScenario;
            idempotencyKey: string;
          };
          const nextStatus = mapScenarioToStatus(payload.scenario);
          const attempt: PaymentAttemptDto = {
            id: `65f0c1a9c4b0e12345678a0${attempts.length + 1}`,
            attemptReference: `SIM-20261225-000${attempts.length + 1}`,
            orderId: currentOrder.id,
            userId: CUSTOMER_USER.id,
            amountPaise: currentOrder.pricing.totalPaise,
            currency: 'INR',
            method: payload.method,
            scenario: payload.scenario,
            status: nextStatus,
            provider: SIMULATION_PROVIDER,
            isSimulated: true,
            paymentNotice: SIMULATION_NOTICE,
            simulatorVersion: '1.0.0',
            createdAt: '2026-12-25T10:01:00.000Z',
            updatedAt: '2026-12-25T10:01:00.000Z',
          };
          attempts.unshift(attempt);
          currentOrder = {
            ...currentOrder,
            paymentStatus: nextStatus,
            orderStatus: nextStatus === 'SIMULATED_SUCCEEDED' ? 'CONFIRMED' : 'PENDING_PAYMENT',
            latestPaymentAttemptId: attempt.id,
          };
          return Promise.resolve(
            jsonResponse(201, {
              success: true,
              data: {
                attempt,
                order: currentOrder,
                events: [],
                isSimulated: true,
                provider: SIMULATION_PROVIDER,
                paymentNotice: SIMULATION_NOTICE,
              },
              meta: { requestId: 'req_sim' },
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
      <MemoryRouter initialEntries={[`/orders/${BASE_ORDER.id}/payment`]}>
        <App />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', {
        name: new RegExp(`Simulated Payment for ${BASE_ORDER.orderNumber}`, 'i'),
      }),
    ).toBeInTheDocument();

    // Persistent simulation-only disclosure and demo method labels
    expect(screen.getByText(SIMULATION_NOTICE)).toBeInTheDocument();
    expect(screen.getByText('Demo Card')).toBeInTheDocument();
    expect(screen.getByText('Demo UPI')).toBeInTheDocument();
    expect(screen.getByText('Demo Wallet')).toBeInTheDocument();

    // Ensure no real credential inputs exist
    expect(screen.queryByLabelText(/card number|cvv|expiry|otp|upi pin/i)).not.toBeInTheDocument();

    // Run DECLINE scenario
    fireEvent.click(screen.getByLabelText(/demo upi/i));
    fireEvent.click(screen.getByLabelText(/decline \(simulated failure\)/i));
    fireEvent.click(screen.getByRole('button', { name: /run simulated payment/i }));

    expect(
      await screen.findByText(/simulated: failed — order is not confirmed/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText('SIM-20261225-0001').length).toBeGreaterThanOrEqual(1);

    // Retry with APPROVE scenario
    fireEvent.click(screen.getByLabelText(/approve \(simulated success\)/i));
    fireEvent.click(screen.getByRole('button', { name: /run simulated payment/i }));

    expect(
      await screen.findByRole('heading', {
        name: /demo payment successful — no money was moved/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('SIM-20261225-0002').length).toBeGreaterThanOrEqual(1);
  });

  it('reloads persisted SIMULATED_PROCESSING state from API on page refresh', async () => {
    const processingOrder: OrderDto = {
      ...BASE_ORDER,
      orderStatus: 'PENDING_PAYMENT',
      paymentStatus: 'SIMULATED_PROCESSING',
      latestPaymentAttemptId: '65f0c1a9c4b0e12345678a99',
    };

    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { user: CUSTOMER_USER, accessToken: 'jwt-1', expiresInSeconds: 900 },
            meta: { requestId: 'req_ref' },
          }),
        );
      }

      if (url.endsWith(`/orders/${BASE_ORDER.id}/payment-history`)) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              orderId: processingOrder.id,
              orderNumber: processingOrder.orderNumber,
              orderStatus: processingOrder.orderStatus,
              paymentStatus: processingOrder.paymentStatus,
              isPaymentSimulated: true,
              paymentNotice: SIMULATION_NOTICE,
              attempts: [
                {
                  id: '65f0c1a9c4b0e12345678a99',
                  attemptReference: 'SIM-20261225-PROC99',
                  orderId: processingOrder.id,
                  userId: CUSTOMER_USER.id,
                  amountPaise: processingOrder.pricing.totalPaise,
                  currency: 'INR',
                  method: 'SIMULATED_CARD',
                  scenario: 'PROCESSING',
                  status: 'SIMULATED_PROCESSING',
                  provider: SIMULATION_PROVIDER,
                  isSimulated: true,
                  paymentNotice: SIMULATION_NOTICE,
                  simulatorVersion: '1.0.0',
                  createdAt: '2026-12-25T10:05:00.000Z',
                  updatedAt: '2026-12-25T10:05:00.000Z',
                },
              ],
              events: [],
            },
            meta: { requestId: 'req_hist' },
          }),
        );
      }

      if (url.endsWith(`/orders/${BASE_ORDER.id}`)) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: processingOrder,
            meta: { requestId: 'req_ord' },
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
      <MemoryRouter initialEntries={[`/orders/${BASE_ORDER.id}/payment`]}>
        <App />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole('heading', { name: /simulated payment is processing/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/SIM-20261225-PROC99/).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.queryByRole('button', { name: /run simulated payment/i }),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
  });

  it('shows Order cancelled rather than processing when a SIMULATED_PROCESSING order is cancelled', async () => {
    const cancelledOrder: OrderDto = {
      ...BASE_ORDER,
      orderStatus: 'CANCELLED',
      paymentStatus: 'SIMULATED_PROCESSING',
      latestPaymentAttemptId: '65f0c1a9c4b0e12345678a99',
    };

    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { user: CUSTOMER_USER, accessToken: 'jwt-1', expiresInSeconds: 900 },
            meta: { requestId: 'req_ref' },
          }),
        );
      }

      if (url.endsWith(`/orders/${BASE_ORDER.id}/payment-history`)) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              orderId: cancelledOrder.id,
              orderNumber: cancelledOrder.orderNumber,
              orderStatus: cancelledOrder.orderStatus,
              paymentStatus: cancelledOrder.paymentStatus,
              isPaymentSimulated: true,
              paymentNotice: SIMULATION_NOTICE,
              attempts: [],
              events: [],
            },
            meta: { requestId: 'req_hist' },
          }),
        );
      }

      if (url.endsWith(`/orders/${BASE_ORDER.id}`)) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: cancelledOrder,
            meta: { requestId: 'req_ord' },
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
      <MemoryRouter initialEntries={[`/orders/${BASE_ORDER.id}/payment`]}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: /order cancelled/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /simulated payment is processing/i }),
    ).not.toBeInTheDocument();
  });

  it('calls /auth/logout when an admin attempts to sign in on the storefront', async () => {
    let logoutCalled = false;
    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/auth/refresh')) {
        return Promise.resolve(
          jsonResponse(401, {
            success: false,
            error: { code: 'INVALID_REFRESH_TOKEN', message: 'Missing' },
            meta: { requestId: 'req_ref' },
          }),
        );
      }

      if (url.includes('/auth/login')) {
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: {
              user: { ...CUSTOMER_USER, role: 'admin' },
              accessToken: 'admin-jwt',
              expiresInSeconds: 900,
            },
            meta: { requestId: 'req_login' },
          }),
        );
      }

      if (url.includes('/auth/logout')) {
        logoutCalled = true;
        return Promise.resolve(
          jsonResponse(200, {
            success: true,
            data: { loggedOut: true },
            meta: { requestId: 'req_logout' },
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
      <MemoryRouter initialEntries={['/login']}>
        <App />
      </MemoryRouter>,
    );

    const emailInput = await screen.findByLabelText(/email/i);
    const passwordInput = screen.getByLabelText(/password/i);
    fireEvent.change(emailInput, { target: { value: 'admin@sappbite.test' } });
    fireEvent.change(passwordInput, { target: { value: 'AdminPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(
      await screen.findByText(/admin accounts cannot sign in to the storefront/i),
    ).toBeInTheDocument();
    expect(logoutCalled).toBe(true);
  });
});

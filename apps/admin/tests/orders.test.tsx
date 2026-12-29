import {
  SIMULATION_NOTICE,
  SIMULATION_PROVIDER,
  type OrderDto,
  type OrderPaymentHistoryData,
} from '@sappbite/contracts';
import { fireEvent, render, screen } from '@testing-library/react';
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

const ADMIN_USER = {
  id: '65a000000000000000000001',
  name: 'Admin User',
  email: 'admin@sappbite.test',
  role: 'admin' as const,
  isActive: true,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};

const PROCESSING_ORDER: OrderDto = {
  id: '65f0c1a9c4b0e12345678999',
  orderNumber: 'SB-20261225-ADMIN01',
  userId: '65a000000000000000000010',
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
  paymentStatus: 'SIMULATED_PROCESSING',
  latestPaymentAttemptId: '65f0c1a9c4b0e12345678a99',
  isPaymentSimulated: true,
  paymentNotice: SIMULATION_NOTICE,
  statusHistory: [
    {
      toStatus: 'PENDING_PAYMENT',
      actorRole: 'customer',
      actorId: '65a000000000000000000010',
      reason: 'Order created awaiting simulated payment',
      changedAt: '2026-12-25T10:00:00.000Z',
    },
  ],
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
};

describe('Admin Orders & Payment Visibility UI', () => {
  beforeEach(() => {
    setAccessToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setAccessToken(null);
  });

  it('lists orders, inspects simulated payment, resolves SIMULATED_PROCESSING, and advances fulfillment', async () => {
    let currentOrder: OrderDto = { ...PROCESSING_ORDER };
    let history: OrderPaymentHistoryData = {
      orderId: currentOrder.id,
      orderNumber: currentOrder.orderNumber,
      orderStatus: currentOrder.orderStatus,
      paymentStatus: currentOrder.paymentStatus,
      isPaymentSimulated: true,
      paymentNotice: SIMULATION_NOTICE,
      attempts: [
        {
          id: '65f0c1a9c4b0e12345678a99',
          attemptReference: 'SIM-20261225-PROC01',
          orderId: currentOrder.id,
          userId: currentOrder.userId,
          amountPaise: currentOrder.pricing.totalPaise,
          currency: 'INR',
          method: 'SIMULATED_CARD',
          scenario: 'PROCESSING',
          status: 'SIMULATED_PROCESSING',
          provider: SIMULATION_PROVIDER,
          isSimulated: true,
          paymentNotice: SIMULATION_NOTICE,
          simulatorVersion: '1.0.0',
          createdAt: '2026-12-25T10:01:00.000Z',
          updatedAt: '2026-12-25T10:01:00.000Z',
        },
      ],
      events: [],
    };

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
              data: { user: ADMIN_USER, accessToken: 'admin-jwt', expiresInSeconds: 900 },
              meta: { requestId: 'req_ref' },
            }),
          );
        }

        if (url.includes('/admin/orders?') && method === 'GET') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                items: [currentOrder],
                pagination: {
                  page: 1,
                  pageSize: 15,
                  totalItems: 1,
                  totalPages: 1,
                  hasNextPage: false,
                  hasPreviousPage: false,
                },
              },
              meta: { requestId: 'req_list' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${currentOrder.id}/payment-history`)) {
          return Promise.resolve(
            jsonResponse(200, { success: true, data: history, meta: { requestId: 'req_hist' } }),
          );
        }

        if (url.endsWith(`/admin/orders/${currentOrder.id}`) && method === 'GET') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: currentOrder,
              meta: { requestId: 'req_det' },
            }),
          );
        }

        if (
          url.endsWith(`/admin/payment-simulations/65f0c1a9c4b0e12345678a99/resolve`) &&
          method === 'POST'
        ) {
          const resolvedAttempt = {
            ...history.attempts[0]!,
            status: 'SIMULATED_SUCCEEDED' as const,
            resolvedAt: '2026-12-25T10:02:00.000Z',
          };
          currentOrder = {
            ...currentOrder,
            orderStatus: 'CONFIRMED',
            paymentStatus: 'SIMULATED_SUCCEEDED',
          };
          history = {
            ...history,
            orderStatus: 'CONFIRMED',
            paymentStatus: 'SIMULATED_SUCCEEDED',
            attempts: [resolvedAttempt],
          };
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                attempt: resolvedAttempt,
                order: currentOrder,
                events: [],
                isSimulated: true,
                provider: SIMULATION_PROVIDER,
                paymentNotice: SIMULATION_NOTICE,
              },
              meta: { requestId: 'req_res' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${currentOrder.id}/status`) && method === 'PATCH') {
          const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
            orderStatus: 'PREPARING';
          };
          currentOrder = {
            ...currentOrder,
            orderStatus: body.orderStatus,
          };
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: currentOrder,
              meta: { requestId: 'req_stat' },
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
      <MemoryRouter initialEntries={['/orders']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('SB-20261225-ADMIN01')).toBeInTheDocument();
    expect(screen.getAllByText('Processing').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('link', { name: /inspect/i }));

    expect(await screen.findByRole('heading', { name: 'SB-20261225-ADMIN01' })).toBeInTheDocument();
    expect(screen.queryByText(SIMULATION_NOTICE)).not.toBeInTheDocument();
    expect(
      screen.getByText(/fulfillment cannot start until payment is completed and confirmed/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /move to preparing/i })).not.toBeInTheDocument();

    // Resolve SIMULATED_PROCESSING -> APPROVE
    fireEvent.click(screen.getByRole('button', { name: /resolve processing payment/i }));

    expect(
      await screen.findByText(/resolved payment \(SIM-20261225-PROC01\)/i),
    ).toBeInTheDocument();

    // Now Move to PREPARING is enabled
    const preparingBtn = await screen.findByRole('button', { name: /move to preparing/i });
    fireEvent.click(preparingBtn);

    expect(await screen.findByText(/order status updated to PREPARING/i)).toBeInTheDocument();
  });

  it('prevents duplicate status transition requests on rapid double-click', async () => {
    let statusPatchCalls = 0;
    const confirmedOrder: OrderDto = {
      ...PROCESSING_ORDER,
      orderStatus: 'CONFIRMED',
      paymentStatus: 'SIMULATED_SUCCEEDED',
    };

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
              data: { user: ADMIN_USER, accessToken: 'admin-jwt', expiresInSeconds: 900 },
              meta: { requestId: 'req_ref' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${confirmedOrder.id}/payment-history`)) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                orderId: confirmedOrder.id,
                orderNumber: confirmedOrder.orderNumber,
                orderStatus: confirmedOrder.orderStatus,
                paymentStatus: confirmedOrder.paymentStatus,
                isPaymentSimulated: true,
                paymentNotice: SIMULATION_NOTICE,
                attempts: [],
                events: [],
              },
              meta: { requestId: 'req_hist' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${confirmedOrder.id}`) && method === 'GET') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: confirmedOrder,
              meta: { requestId: 'req_det' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${confirmedOrder.id}/status`) && method === 'PATCH') {
          statusPatchCalls += 1;
          return new Promise<Response>((resolve) => {
            setTimeout(() => {
              resolve(
                jsonResponse(200, {
                  success: true,
                  data: { ...confirmedOrder, orderStatus: 'PREPARING' },
                  meta: { requestId: 'req_stat' },
                }),
              );
            }, 30);
          });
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
      <MemoryRouter initialEntries={[`/orders/${confirmedOrder.id}`]}>
        <App />
      </MemoryRouter>,
    );

    const preparingBtn = await screen.findByRole('button', { name: /move to preparing/i });
    fireEvent.click(preparingBtn);
    fireEvent.click(preparingBtn);

    expect(await screen.findByText(/order status updated to PREPARING/i)).toBeInTheDocument();
    expect(statusPatchCalls).toBe(1);
  });

  it('applies optimistic history fallback when DECLINE resolution succeeds but payment-history refresh fails', async () => {
    let historyCalls = 0;
    const processingOrder: OrderDto = { ...PROCESSING_ORDER };
    const processingAttempt = {
      id: '65f0c1a9c4b0e12345678a99',
      attemptReference: 'SIM-20261225-PROC01',
      orderId: processingOrder.id,
      userId: processingOrder.userId,
      amountPaise: processingOrder.pricing.totalPaise,
      currency: 'INR' as const,
      method: 'SIMULATED_CARD' as const,
      scenario: 'PROCESSING' as const,
      status: 'SIMULATED_PROCESSING' as const,
      provider: SIMULATION_PROVIDER,
      isSimulated: true as const,
      paymentNotice: SIMULATION_NOTICE,
      simulatorVersion: '1.0.0',
      createdAt: '2026-12-25T10:01:00.000Z',
      updatedAt: '2026-12-25T10:01:00.000Z',
    };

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
              data: { user: ADMIN_USER, accessToken: 'admin-jwt', expiresInSeconds: 900 },
              meta: { requestId: 'req_ref' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${processingOrder.id}/payment-history`)) {
          historyCalls += 1;
          if (historyCalls === 1) {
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
                  attempts: [processingAttempt],
                  events: [],
                },
                meta: { requestId: 'req_hist_1' },
              }),
            );
          }
          return Promise.reject(new Error('Transient network failure'));
        }

        if (url.endsWith(`/admin/orders/${processingOrder.id}`) && method === 'GET') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: processingOrder,
              meta: { requestId: 'req_det' },
            }),
          );
        }

        if (
          url.endsWith(`/admin/payment-simulations/${processingAttempt.id}/resolve`) &&
          method === 'POST'
        ) {
          const declinedOrder: OrderDto = {
            ...processingOrder,
            paymentStatus: 'SIMULATED_FAILED',
          };
          const declinedAttempt = {
            ...processingAttempt,
            status: 'SIMULATED_FAILED' as const,
            resolvedAt: '2026-12-25T10:02:00.000Z',
            updatedAt: '2026-12-25T10:02:00.000Z',
          };
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                attempt: declinedAttempt,
                order: declinedOrder,
                events: [
                  {
                    id: '65f0c1a9c4b0e12345678b01',
                    eventKey: 'evt_proc_decline',
                    attemptId: declinedAttempt.id,
                    orderId: processingOrder.id,
                    eventType: 'ADMIN_RESOLVED_SIMULATION_FAILED',
                    previousStatus: 'SIMULATED_PROCESSING',
                    nextStatus: 'SIMULATED_FAILED',
                    result: 'DECLINED',
                    diagnosticMessage: 'Admin declined processing simulation.',
                    occurredAt: '2026-12-25T10:02:00.000Z',
                    isSimulated: true,
                  },
                ],
                isSimulated: true,
                provider: SIMULATION_PROVIDER,
                paymentNotice: SIMULATION_NOTICE,
              },
              meta: { requestId: 'req_resolve' },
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
      <MemoryRouter initialEntries={[`/orders/${processingOrder.id}`]}>
        <App />
      </MemoryRouter>,
    );

    const outcomeSelect = await screen.findByLabelText(/outcome/i);
    fireEvent.change(outcomeSelect, { target: { value: 'DECLINE' } });
    fireEvent.click(screen.getByRole('button', { name: /resolve processing payment/i }));

    expect(
      await screen.findByText(/resolved payment \(SIM-20261225-PROC01\) as Failed/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /resolve processing payment/i }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('Failed').length).toBeGreaterThanOrEqual(2);
  });

  it('BUG-09 & BUG-17: renders delivery instructions, sends audit reason, and confirms before cancelling', async () => {
    const confirmedOrder: OrderDto = {
      ...PROCESSING_ORDER,
      orderStatus: 'CONFIRMED',
      paymentStatus: 'SIMULATED_SUCCEEDED',
      deliveryAddress: {
        ...PROCESSING_ORDER.deliveryAddress,
        instructions: 'Leave at security desk',
      },
    };
    const patchPayloads: Array<{ orderStatus: string; reason?: string }> = [];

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
              data: { user: ADMIN_USER, accessToken: 'admin-jwt', expiresInSeconds: 900 },
              meta: { requestId: 'req_ref' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${confirmedOrder.id}/payment-history`)) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                orderId: confirmedOrder.id,
                orderNumber: confirmedOrder.orderNumber,
                orderStatus: confirmedOrder.orderStatus,
                paymentStatus: confirmedOrder.paymentStatus,
                isPaymentSimulated: true,
                paymentNotice: SIMULATION_NOTICE,
                attempts: [],
                events: [],
              },
              meta: { requestId: 'req_hist' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${confirmedOrder.id}`) && method === 'GET') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: confirmedOrder,
              meta: { requestId: 'req_det' },
            }),
          );
        }

        if (url.endsWith(`/admin/orders/${confirmedOrder.id}/status`) && method === 'PATCH') {
          const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
            orderStatus: OrderDto['orderStatus'];
            reason?: string;
          };
          patchPayloads.push(body);
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: { ...confirmedOrder, orderStatus: body.orderStatus },
              meta: { requestId: 'req_stat' },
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

    expect(await screen.findByText('Leave at security desk')).toBeInTheDocument();

    // Clicking Move to CANCELLED opens confirmation without firing PATCH
    fireEvent.click(screen.getByRole('button', { name: /move to cancelled/i }));
    expect(screen.getByText(/confirm order cancellation\?/i)).toBeInTheDocument();
    expect(patchPayloads).toHaveLength(0);

    // Dismissing keeps order
    fireEvent.click(screen.getByRole('button', { name: /keep order/i }));
    expect(screen.queryByText(/confirm order cancellation\?/i)).not.toBeInTheDocument();

    // Enter audit reason and confirm cancellation
    fireEvent.change(screen.getByLabelText(/audit reason/i), {
      target: { value: 'Customer requested demo tasting cancel' },
    });
    fireEvent.click(screen.getByRole('button', { name: /move to cancelled/i }));
    fireEvent.click(screen.getByRole('button', { name: /confirm cancel/i }));

    expect(await screen.findByText(/order status updated to CANCELLED/i)).toBeInTheDocument();
    expect(patchPayloads).toEqual([
      { orderStatus: 'CANCELLED', reason: 'Customer requested demo tasting cancel' },
    ]);
  });
});

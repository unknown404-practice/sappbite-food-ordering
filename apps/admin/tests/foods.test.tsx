import type { FoodDto } from '@sappbite/contracts';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app/App';
import { parseRupeesToPaise } from '../src/features/foods/admin-foods.api';
import { setAccessToken } from '../src/lib/api-client';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const ADMIN_USER = {
  id: '65a000000000000000000099',
  name: 'SappBite Admin',
  email: 'admin@sappbite.local',
  role: 'admin' as const,
  isActive: true,
  createdAt: '2026-12-22T00:00:00.000Z',
  updatedAt: '2026-12-22T00:00:00.000Z',
};

const SAMPLE_FOOD = {
  id: '65f0c1a9c4b0e1234567890a',
  name: 'Greek Garden Salad',
  slug: 'greek-garden-salad',
  description: 'Crisp cucumber, cherry tomatoes, olives, and feta.',
  pricePaise: 21900,
  category: 'Salad' as const,
  imageKey: 'food-550e8400-e29b-41d4-a716-446655440000.webp',
  isAvailable: true,
  isActive: true,
  createdAt: '2026-12-23T00:00:00.000Z',
  updatedAt: '2026-12-23T00:00:00.000Z',
};

describe('Admin dashboard and food catalog management UI', () => {
  beforeEach(() => {
    setAccessToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('converts rupee strings to integer paise cleanly and rejects invalid inputs', () => {
    expect(parseRupeesToPaise('219')).toBe(21900);
    expect(parseRupeesToPaise('219.5')).toBe(21950);
    expect(parseRupeesToPaise('19.99')).toBe(1999);
    expect(parseRupeesToPaise('0.50')).toBeNull();
    expect(parseRupeesToPaise('12.345')).toBeNull();
    expect(parseRupeesToPaise('abc')).toBeNull();
  });

  it('renders real dashboard summary cards and handles API retry on failure', async () => {
    let dashboardCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: { user: ADMIN_USER, accessToken: 'admin-jwt', expiresInSeconds: 900 },
              meta: { requestId: 'req_r' },
            }),
          );
        }
        if (url.endsWith('/admin/dashboard')) {
          dashboardCalls += 1;
          if (dashboardCalls === 1) {
            return Promise.resolve(
              jsonResponse(500, {
                success: false,
                error: { code: 'DB_ERROR', message: 'Temporary database failure.' },
                meta: { requestId: 'req_d1' },
              }),
            );
          }
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                totalFoods: 32,
                availableFoods: 30,
                unavailableFoods: 2,
                archivedFoods: 1,
                categoryCount: 8,
                totalOrders: 4,
                pendingOrders: 2,
                totalSimulatedRevenuePaise: 125000,
                totalCustomers: 6,
                paymentMode: 'SIMULATION_ONLY',
              },
              meta: { requestId: 'req_d2' },
            }),
          );
        }
        return Promise.resolve(jsonResponse(404, {}));
      }),
    );

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Temporary database failure.');

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByText('₹1,250.00')).toBeInTheDocument();
    expect(screen.getByText('32')).toBeInTheDocument();
    expect(screen.getByText('Across 8 categories')).toBeInTheDocument();
  });

  it('lists foods, toggles availability, uploads image, creates a food item, and archives via dialog', async () => {
    let foods: FoodDto[] = [SAMPLE_FOOD];

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? 'GET';

        if (url.endsWith('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: { user: ADMIN_USER, accessToken: 'admin-jwt', expiresInSeconds: 900 },
              meta: { requestId: 'req_r' },
            }),
          );
        }

        if (url.includes('/admin/foods') && method === 'GET') {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                items: foods,
                pagination: {
                  page: 1,
                  pageSize: 10,
                  totalItems: foods.length,
                  totalPages: 1,
                  hasNextPage: false,
                  hasPreviousPage: false,
                },
              },
              meta: { requestId: 'req_list' },
            }),
          );
        }

        if (url.endsWith('/availability') && method === 'PATCH') {
          const updated = { ...SAMPLE_FOOD, isAvailable: false };
          foods = [updated];
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: updated,
              meta: { requestId: 'req_avail' },
            }),
          );
        }

        if (url.endsWith('/admin/uploads/food-image') && method === 'POST') {
          return Promise.resolve(
            jsonResponse(201, {
              success: true,
              data: {
                imageKey: 'food-uploaded-uuid.webp',
                imageUrl: '/api/v1/uploads/foods/food-uploaded-uuid.webp',
                mimeType: 'image/webp',
                sizeBytes: 4096,
                width: 800,
                height: 600,
              },
              meta: { requestId: 'req_up' },
            }),
          );
        }

        if (url.endsWith('/admin/foods') && method === 'POST') {
          const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
            name: string;
            slug: string;
            description: string;
            pricePaise: number;
            category: 'Rolls';
            imageKey: string;
            isAvailable: boolean;
          };
          const created = {
            ...SAMPLE_FOOD,
            id: '65f0c1a9c4b0e1234567890b',
            ...body,
          };
          foods = [created, ...foods];
          return Promise.resolve(
            jsonResponse(201, {
              success: true,
              data: created,
              meta: { requestId: 'req_create' },
            }),
          );
        }

        if (url.includes('/admin/foods/') && method === 'DELETE') {
          const target = foods[0]!;
          foods = foods.slice(1);
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                action: 'archived',
                food: { ...target, isActive: false, isAvailable: false },
              },
              meta: { requestId: 'req_del' },
            }),
          );
        }

        return Promise.resolve(jsonResponse(404, {}));
      }),
    );

    render(
      <MemoryRouter initialEntries={['/foods']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Greek Garden Salad')).toBeInTheDocument();
    expect(screen.getByText('₹219.00')).toBeInTheDocument();

    // Verify graceful fallback when image errors
    const img = screen.getByAltText('Greek Garden Salad');
    fireEvent.error(img);
    expect(await screen.findByText('No image')).toBeInTheDocument();

    // Toggle availability
    fireEvent.click(screen.getByRole('button', { name: 'Available' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /Greek Garden Salad is now unavailable/i,
      );
    });

    // Open Add food modal
    fireEvent.click(screen.getByRole('button', { name: /\+ add food item/i }));
    const dialog = await screen.findByRole('dialog', { name: /add new food item/i });

    // Upload an image
    const fileInput = within(dialog).getByLabelText(/upload image/i);
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'paneer.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });
    expect(await within(dialog).findByText(/Uploaded 800×600 WebP/i)).toBeInTheDocument();

    // Fill fields and submit
    fireEvent.change(within(dialog).getByLabelText(/dish name/i), {
      target: { value: 'Smoked Paneer Roll' },
    });
    fireEvent.change(within(dialog).getByLabelText(/category/i), {
      target: { value: 'Rolls' },
    });
    fireEvent.change(within(dialog).getByLabelText(/price \(inr/i), {
      target: { value: '249.50' },
    });
    fireEvent.change(within(dialog).getByLabelText(/description/i), {
      target: { value: 'Charred cottage cheese wrapped in flaky paratha.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /create food item/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Created "Smoked Paneer Roll"/i);
    });
    expect(screen.getByText('₹249.50')).toBeInTheDocument();

    // Remove / archive confirmation dialog
    const removeButtons = screen.getAllByRole('button', { name: /remove/i });
    fireEvent.click(removeButtons[0]!);
    const confirmDialog = await screen.findByRole('dialog', {
      name: /remove or archive food item/i,
    });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: /confirm removal/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /archived to preserve existing order history/i,
      );
    });
  });

  it('clamps page back to the last valid page when removing the only item on page 2', async () => {
    let page2Deleted = false;
    const page1Item = { ...SAMPLE_FOOD, id: '65f0c1a9c4b0e12345678911', name: 'Page 1 Dish' };
    const page2Item = { ...SAMPLE_FOOD, id: '65f0c1a9c4b0e12345678912', name: 'Page 2 Dish' };

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? 'GET';

        if (url.endsWith('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: { user: ADMIN_USER, accessToken: 'admin-jwt', expiresInSeconds: 900 },
              meta: { requestId: 'req_r' },
            }),
          );
        }

        if (url.includes('/admin/foods') && method === 'GET') {
          const parsedUrl = new URL(url, 'http://localhost');
          const requestedPage = Number(parsedUrl.searchParams.get('page') ?? '1');
          if (!page2Deleted) {
            return Promise.resolve(
              jsonResponse(200, {
                success: true,
                data: {
                  items: requestedPage === 2 ? [page2Item] : [page1Item],
                  pagination: {
                    page: requestedPage,
                    pageSize: 10,
                    totalItems: 11,
                    totalPages: 2,
                    hasNextPage: requestedPage < 2,
                    hasPreviousPage: requestedPage > 1,
                  },
                },
                meta: { requestId: 'req_list' },
              }),
            );
          }

          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                items: requestedPage === 1 ? [page1Item] : [],
                pagination: {
                  page: requestedPage,
                  pageSize: 10,
                  totalItems: 1,
                  totalPages: 1,
                  hasNextPage: false,
                  hasPreviousPage: requestedPage > 1,
                },
              },
              meta: { requestId: 'req_list_after' },
            }),
          );
        }

        if (url.includes('/admin/foods/') && method === 'DELETE') {
          page2Deleted = true;
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: {
                action: 'deleted',
                food: page2Item,
              },
              meta: { requestId: 'req_del' },
            }),
          );
        }

        return Promise.resolve(jsonResponse(404, {}));
      }),
    );

    render(
      <MemoryRouter initialEntries={['/foods']}>
        <App />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Page 1 Dish')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page 2 Dish')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));
    const confirmDialog = await screen.findByRole('dialog', {
      name: /remove or archive food item/i,
    });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: /confirm removal/i }));

    expect(await screen.findByText('Page 1 Dish')).toBeInTheDocument();
  });

  it('validates invalid imageKey and oversized description in FoodFormModal and aborts dashboard fetch on unmount', async () => {
    let dashboardSignal: AbortSignal | undefined;
    let createCalls = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? 'GET';

        if (url.endsWith('/auth/refresh')) {
          return Promise.resolve(
            jsonResponse(200, {
              success: true,
              data: { user: ADMIN_USER, accessToken: 'admin-jwt', expiresInSeconds: 900 },
              meta: { requestId: 'req_r' },
            }),
          );
        }

        if (url.endsWith('/admin/dashboard')) {
          dashboardSignal = init?.signal ?? undefined;
          return new Promise<Response>(() => {
            // Keep pending to verify unmount abort
          });
        }

        if (url.includes('/admin/foods') && method === 'GET') {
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
              meta: { requestId: 'req_list' },
            }),
          );
        }

        if (url.endsWith('/admin/foods') && method === 'POST') {
          createCalls += 1;
        }

        return Promise.resolve(jsonResponse(404, {}));
      }),
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <App />
      </MemoryRouter>,
    );

    await waitFor(() => expect(dashboardSignal).toBeDefined());
    expect(dashboardSignal?.aborted).toBe(false);
    unmount();
    expect(dashboardSignal?.aborted).toBe(true);

    render(
      <MemoryRouter initialEntries={['/foods']}>
        <App />
      </MemoryRouter>,
    );

    const addBtn = await screen.findByRole('button', { name: /\+ add food item/i });
    fireEvent.click(addBtn);

    fireEvent.change(screen.getByLabelText(/dish name/i), { target: { value: 'Test Salad' } });
    fireEvent.change(screen.getByLabelText(/price \(inr/i), { target: { value: '199.00' } });
    fireEvent.change(screen.getByLabelText(/description/i), {
      target: { value: 'a'.repeat(601) },
    });
    fireEvent.change(screen.getByLabelText(/image key/i), {
      target: { value: '../escape.webp' },
    });

    fireEvent.click(screen.getByRole('button', { name: /create food item/i }));

    expect(
      await screen.findByText(/description must be between 5 and 600 characters/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/please upload a food image or provide a valid image key/i),
    ).toBeInTheDocument();
    expect(createCalls).toBe(0);
  });

  it('BUG-22: parseRupeesToPaise strips commas, currency symbol, and whitespace', () => {
    expect(parseRupeesToPaise('₹ 1,200.50')).toBe(120050);
    expect(parseRupeesToPaise('1,200')).toBe(120000);
    expect(parseRupeesToPaise('249.99')).toBe(24999);
    expect(parseRupeesToPaise('abc')).toBeNull();
  });
});

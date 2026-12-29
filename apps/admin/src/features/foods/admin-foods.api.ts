import type {
  AdminDashboardSummary,
  CreateFoodRequest,
  DeleteFoodData,
  FoodCategory,
  FoodDto,
  FoodListData,
  UpdateFoodRequest,
  UploadedFoodImageData,
} from '@sappbite/contracts';
import { apiRequest } from '../../lib/api-client';

export interface FetchAdminFoodsParams {
  search?: string;
  category?: FoodCategory | '';
  available?: 'all' | 'true' | 'false';
  active?: 'all' | 'true' | 'false';
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}

export async function fetchAdminDashboard(signal?: AbortSignal): Promise<AdminDashboardSummary> {
  return apiRequest<AdminDashboardSummary>('/admin/dashboard', {
    auth: true,
    ...(signal ? { signal } : {}),
  });
}

export async function fetchAdminFoods(params: FetchAdminFoodsParams): Promise<FoodListData> {
  const searchParams = new URLSearchParams();

  if (params.search && params.search.trim().length > 0) {
    searchParams.set('search', params.search.trim());
  }
  if (params.category) {
    searchParams.set('category', params.category);
  }
  if (params.available && params.available !== 'all') {
    searchParams.set('available', params.available);
  }
  if (params.active) {
    searchParams.set('active', params.active);
  }
  if (params.page) {
    searchParams.set('page', String(params.page));
  }
  if (params.pageSize) {
    searchParams.set('pageSize', String(params.pageSize));
  }

  const query = searchParams.toString();
  const path = query ? `/admin/foods?${query}` : '/admin/foods';
  return apiRequest<FoodListData>(path, {
    auth: true,
    ...(params.signal ? { signal: params.signal } : {}),
  });
}

export async function createAdminFood(input: CreateFoodRequest): Promise<FoodDto> {
  return apiRequest<FoodDto>('/admin/foods', {
    method: 'POST',
    body: input,
    auth: true,
  });
}

export async function updateAdminFood(id: string, input: UpdateFoodRequest): Promise<FoodDto> {
  return apiRequest<FoodDto>(`/admin/foods/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input,
    auth: true,
  });
}

export async function toggleAdminFoodAvailability(
  id: string,
  isAvailable: boolean,
): Promise<FoodDto> {
  return apiRequest<FoodDto>(`/admin/foods/${encodeURIComponent(id)}/availability`, {
    method: 'PATCH',
    body: { isAvailable },
    auth: true,
  });
}

export async function deleteOrArchiveAdminFood(id: string): Promise<DeleteFoodData> {
  return apiRequest<DeleteFoodData>(`/admin/foods/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    auth: true,
  });
}

export function parseRupeesToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const [wholePart = '0', fracPart = ''] = cleaned.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const paise = Number.parseInt(wholePart, 10) * 100 + Number.parseInt(paddedFrac, 10);
  if (!Number.isSafeInteger(paise) || paise < 100 || paise > 10_000_000) {
    return null;
  }
  return paise;
}

export async function uploadAdminFoodImage(file: File): Promise<UploadedFoodImageData> {
  const formData = new FormData();
  formData.append('image', file);
  return apiRequest<UploadedFoodImageData>('/admin/uploads/food-image', {
    method: 'POST',
    body: formData,
    auth: true,
  });
}

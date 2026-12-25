import type {
  OrderDto,
  OrderListData,
  OrderPaymentHistoryData,
  OrderStatus,
  PaymentResolveOutcome,
  PaymentSimulationResultDto,
  PaymentStatus,
} from '@sappbite/contracts';
import { apiRequest } from '../../lib/api-client';

export interface AdminOrderFilterParams {
  status?: OrderStatus | '';
  paymentStatus?: PaymentStatus | '';
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
}

export async function fetchAdminOrders(params: AdminOrderFilterParams): Promise<OrderListData> {
  const qs = new URLSearchParams();
  if (params.status) {
    qs.set('status', params.status);
  }
  if (params.paymentStatus) {
    qs.set('paymentStatus', params.paymentStatus);
  }
  if (params.search && params.search.trim().length > 0) {
    qs.set('search', params.search.trim());
  }
  if (params.dateFrom) {
    qs.set('dateFrom', params.dateFrom);
  }
  if (params.dateTo) {
    qs.set('dateTo', params.dateTo);
  }
  qs.set('page', String(params.page ?? 1));
  qs.set('pageSize', String(params.pageSize ?? 20));

  return apiRequest<OrderListData>(`/admin/orders?${qs.toString()}`, {
    auth: true,
    ...(params.signal ? { signal: params.signal } : {}),
  });
}

export async function fetchAdminOrderDetail(
  orderId: string,
  signal?: AbortSignal,
): Promise<OrderDto> {
  return apiRequest<OrderDto>(`/admin/orders/${encodeURIComponent(orderId)}`, {
    auth: true,
    ...(signal ? { signal } : {}),
  });
}

export async function fetchAdminOrderPaymentHistory(
  orderId: string,
  signal?: AbortSignal,
): Promise<OrderPaymentHistoryData> {
  return apiRequest<OrderPaymentHistoryData>(
    `/admin/orders/${encodeURIComponent(orderId)}/payment-history`,
    {
      auth: true,
      ...(signal ? { signal } : {}),
    },
  );
}

export async function updateAdminOrderStatus(
  orderId: string,
  orderStatus: OrderStatus,
  reason?: string,
): Promise<OrderDto> {
  return apiRequest<OrderDto>(`/admin/orders/${encodeURIComponent(orderId)}/status`, {
    method: 'PATCH',
    auth: true,
    body: {
      orderStatus,
      ...(reason && reason.trim().length > 0 ? { reason: reason.trim() } : {}),
    },
  });
}

export async function resolveAdminProcessingSimulation(
  attemptId: string,
  outcome: PaymentResolveOutcome,
  reason?: string,
): Promise<PaymentSimulationResultDto> {
  return apiRequest<PaymentSimulationResultDto>(
    `/admin/payment-simulations/${encodeURIComponent(attemptId)}/resolve`,
    {
      method: 'POST',
      auth: true,
      body: {
        outcome,
        ...(reason && reason.trim().length > 0 ? { reason: reason.trim() } : {}),
      },
    },
  );
}

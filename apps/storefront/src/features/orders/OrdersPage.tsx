import { ORDER_STATUSES, type OrderListData, type OrderStatus } from '@sappbite/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Price } from '../../components/Price';
import { Skeleton } from '../../components/Skeleton';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  formatOrderStatusLabel,
  formatOrderTimestamp,
  formatPaymentStatusLabel,
  getOrderStatusBadgeVariant,
  getPaymentStatusBadgeVariant,
} from './order-formatters';

export function OrdersPage() {
  const [data, setData] = useState<OrderListData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');

  const [reloadSeq, setReloadSeq] = useState(0);

  const retryLoad = useCallback(() => {
    setStatus('loading');
    setError(null);
    setReloadSeq((seq) => seq + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      page: String(page),
      pageSize: '10',
    });
    if (statusFilter) {
      params.set('status', statusFilter);
    }

    void (async () => {
      try {
        const result = await apiRequest<OrderListData>(`/orders?${params.toString()}`, {
          auth: true,
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          return;
        }
        setData(result);
        setError(null);
        setStatus('ready');
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setError(err instanceof ApiClientError ? err.message : 'Unable to load your orders.');
        setStatus('error');
      }
    })();

    return () => controller.abort();
  }, [page, statusFilter, reloadSeq]);

  return (
    <div className="page-stack">
      <div className="cart-page-header">
        <div>
          <p className="eyebrow">Order History</p>
          <h1>Orders</h1>
        </div>

        <div className="orders-filter-row">
          <label htmlFor="order-status-filter" className="sr-only">
            Filter by order status
          </label>
          <select
            id="order-status-filter"
            className="input-control"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value as OrderStatus | '');
            }}
          >
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((orderStatus) => (
              <option key={orderStatus} value={orderStatus}>
                {formatOrderStatusLabel(orderStatus)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {status === 'loading' && !data ? (
        <section className="page-stack" aria-label="Loading orders">
          <Skeleton width="100%" height="7rem" />
          <Skeleton width="100%" height="7rem" />
        </section>
      ) : null}

      {status === 'error' ? (
        <ErrorState
          title="Unable to load your orders"
          message={error ?? 'Please try again.'}
          onRetry={retryLoad}
        />
      ) : null}

      {status === 'ready' && data && data.items.length === 0 ? (
        <EmptyState
          title={statusFilter ? 'No matching orders' : 'No orders yet'}
          description={
            statusFilter
              ? 'Try clearing the status filter to view all of your orders.'
              : 'When you place an order from your cart, it will appear here with its live status timeline.'
          }
          action={
            statusFilter ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setPage(1);
                  setStatusFilter('');
                }}
              >
                Show all orders
              </Button>
            ) : (
              <Link className="btn btn-primary" to="/menu">
                Browse menu
              </Link>
            )
          }
        />
      ) : null}

      {status !== 'error' && data && data.items.length > 0 ? (
        <>
          <ul className="orders-list" aria-label="Order list">
            {data.items.map((order) => {
              const totalCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
              const itemSummary = order.items
                .slice(0, 3)
                .map((item) => `${item.quantity}× ${item.name}`)
                .join(', ');
              const extraCount = order.items.length > 3 ? ` +${order.items.length - 3} more` : '';

              return (
                <li key={order.id} className="order-card">
                  <div className="order-card-top">
                    <div>
                      <p className="order-number">{order.orderNumber}</p>
                      <p className="order-date">{formatOrderTimestamp(order.createdAt)}</p>
                    </div>
                    <div className="order-card-badges">
                      <Badge variant={getOrderStatusBadgeVariant(order.orderStatus)}>
                        {formatOrderStatusLabel(order.orderStatus)}
                      </Badge>
                      <Badge variant={getPaymentStatusBadgeVariant(order.paymentStatus)}>
                        {formatPaymentStatusLabel(order.paymentStatus)}
                      </Badge>
                    </div>
                  </div>

                  <p className="order-card-items">
                    {totalCount} {totalCount === 1 ? 'item' : 'items'} — {itemSummary}
                    {extraCount}
                  </p>

                  <div className="order-card-bottom">
                    <div className="order-card-total">
                      <span>Total</span>
                      <Price paise={order.pricing.totalPaise} />
                    </div>
                    <Link className="btn btn-secondary btn-sm" to={`/orders/${order.id}`}>
                      View details
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>

          {data.pagination.totalPages > 1 ? (
            <div className="pagination-row">
              <Button
                variant="secondary"
                size="sm"
                disabled={!data.pagination.hasPreviousPage}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span>
                Page {data.pagination.page} of {data.pagination.totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={!data.pagination.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

import {
  formatINR,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  type OrderDto,
  type OrderStatus,
  type PaginationMeta,
  type PaymentStatus,
} from '@sappbite/contracts';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchAdminOrders } from './admin-orders.api';

const PAGE_SIZE = 15;

function getStatusPillClass(statusValue: OrderStatus | PaymentStatus): string {
  switch (statusValue) {
    case 'CONFIRMED':
    case 'DELIVERED':
    case 'SIMULATED_SUCCEEDED':
      return 'status-pill status-pill-success';
    case 'CANCELLED':
    case 'SIMULATED_FAILED':
    case 'SIMULATED_CANCELLED':
      return 'status-pill status-pill-danger';
    case 'PENDING_PAYMENT':
    case 'SIMULATED_TIMEOUT':
      return 'status-pill status-pill-warning';
    case 'SIMULATED_PROCESSING':
    case 'SIMULATED_PENDING':
      return 'status-pill status-pill-sim';
    default:
      return 'status-pill';
  }
}

function formatPaymentStatusLabel(statusValue: PaymentStatus): string {
  switch (statusValue) {
    case 'NOT_STARTED':
      return 'Not started';
    case 'SIMULATED_PENDING':
      return 'Pending';
    case 'SIMULATED_PROCESSING':
      return 'Processing';
    case 'SIMULATED_SUCCEEDED':
      return 'Paid';
    case 'SIMULATED_FAILED':
      return 'Failed';
    case 'SIMULATED_CANCELLED':
      return 'Cancelled';
    case 'SIMULATED_TIMEOUT':
      return 'Timed out';
  }
}

export function OrdersPage() {
  const [items, setItems] = useState<OrderDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    fetchAdminOrders({
      status,
      paymentStatus,
      search,
      page,
      pageSize: PAGE_SIZE,
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        setItems(data.items);
        setPagination(data.pagination);
        setError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load orders.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [status, paymentStatus, search, page, reloadToken]);

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadToken((n) => n + 1);
  }

  return (
    <section className="admin-page" aria-labelledby="admin-orders-heading">
      <div className="admin-page-header">
        <div>
          <p className="eyebrow">Fulfillment & Payment Queue</p>
          <h1 id="admin-orders-heading">Orders</h1>
        </div>
      </div>

      <div className="filter-bar" role="search" aria-label="Filter orders">
        <div className="filter-field">
          <label htmlFor="order-search">Search</label>
          <input
            id="order-search"
            type="search"
            value={search}
            placeholder="Order #, customer name, email"
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />
        </div>

        <div className="filter-field">
          <label htmlFor="order-status-filter">Order Status</label>
          <select
            id="order-status-filter"
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value as OrderStatus | '');
            }}
          >
            <option value="">All order statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="payment-status-filter">Payment Status</label>
          <select
            id="payment-status-filter"
            value={paymentStatus}
            onChange={(e) => {
              setPage(1);
              setPaymentStatus(e.target.value as PaymentStatus | '');
            }}
          >
            <option value="">All payment states</option>
            {PAYMENT_STATUSES.map((p) => (
              <option key={p} value={p}>
                {formatPaymentStatusLabel(p)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="admin-loading-panel" aria-busy="true">
          <p>Loading orders...</p>
        </div>
      ) : error ? (
        <div className="admin-error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="btn-secondary" onClick={handleRetry}>
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="admin-empty-panel">
          <p>No orders match the current filters.</p>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Fulfillment</th>
                  <th>Payment</th>
                  <th>Created</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong className="admin-order-num">{order.orderNumber}</strong>
                    </td>
                    <td>
                      <div>{order.deliveryAddress.recipientName}</div>
                      <small>{order.deliveryAddress.email}</small>
                    </td>
                    <td>{order.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                    <td>{formatINR(order.pricing.totalPaise)}</td>
                    <td>
                      <span className={getStatusPillClass(order.orderStatus)}>
                        {order.orderStatus}
                      </span>
                    </td>
                    <td>
                      <span className={getStatusPillClass(order.paymentStatus)}>
                        {formatPaymentStatusLabel(order.paymentStatus)}
                      </span>
                    </td>
                    <td>{new Date(order.createdAt).toLocaleString('en-IN')}</td>
                    <td>
                      <Link className="btn-secondary btn-sm" to={`/orders/${order.id}`}>
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination && pagination.totalPages > 1 ? (
            <div className="pagination-bar">
              <button
                type="button"
                className="btn-secondary"
                disabled={!pagination.hasPreviousPage}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems} total)
              </span>
              <button
                type="button"
                className="btn-secondary"
                disabled={!pagination.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

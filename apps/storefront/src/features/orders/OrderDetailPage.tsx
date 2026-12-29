import { formatOrderStatusReason, type OrderDto } from '@sappbite/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../../components/Badge';
import { ErrorState } from '../../components/ErrorState';
import { FoodImage } from '../../components/FoodImage';
import { Price } from '../../components/Price';
import { Skeleton } from '../../components/Skeleton';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  formatOrderStatusLabel,
  formatOrderTimestamp,
  formatPaymentStatusLabel,
  getOrderStatusBadgeVariant,
  getPaymentStatusBadgeVariant,
  getSimulationStatusMessage,
} from './order-formatters';

export function OrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<{ orderId: string; message: string } | null>(null);

  const [reloadSeq, setReloadSeq] = useState(0);

  const retryLoad = useCallback(() => {
    setStatus('loading');
    setError(null);
    setReloadSeq((seq) => seq + 1);
  }, []);

  useEffect(() => {
    if (!orderId) {
      return;
    }

    const controller = new AbortController();
    void (async () => {
      try {
        const data = await apiRequest<OrderDto>(`/orders/${encodeURIComponent(orderId)}`, {
          auth: true,
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          return;
        }
        setOrder(data);
        setError(null);
        setStatus('ready');
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setError({
          orderId,
          message: err instanceof ApiClientError ? err.message : 'Unable to load order details.',
        });
        setStatus('error');
      }
    })();

    return () => controller.abort();
  }, [orderId, reloadSeq]);

  const orderStatus = order?.orderStatus;
  const loadedOrderId = order?.id;

  useEffect(() => {
    if (
      !orderId ||
      loadedOrderId !== orderId ||
      orderStatus === undefined ||
      orderStatus === 'DELIVERED' ||
      orderStatus === 'CANCELLED'
    ) {
      return;
    }

    let active = true;
    const controller = new AbortController();
    const intervalId = window.setInterval(() => {
      void apiRequest<OrderDto>(`/orders/${encodeURIComponent(orderId)}`, {
        auth: true,
        signal: controller.signal,
      })
        .then((data) => {
          if (active && !controller.signal.aborted) {
            setOrder(data);
          }
        })
        .catch(() => {
          // Ignore transient background poll errors
        });
    }, 15_000);

    return () => {
      active = false;
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [orderId, loadedOrderId, orderStatus]);

  if (!orderId) {
    return (
      <ErrorState title="Unable to load order" message="Missing order ID." onRetry={retryLoad} />
    );
  }

  const activeError = error?.orderId === orderId ? error.message : null;

  if (status === 'loading' || (!activeError && order?.id !== orderId)) {
    return (
      <section className="page-stack" aria-label="Loading order details">
        <Skeleton width="16rem" height="2rem" />
        <Skeleton width="100%" height="10rem" />
        <Skeleton width="100%" height="10rem" />
      </section>
    );
  }

  if (activeError || !order || order.id !== orderId) {
    return (
      <ErrorState
        title="Unable to load order"
        message={activeError ?? 'Order not found.'}
        onRetry={retryLoad}
      />
    );
  }

  return (
    <div className="page-stack">
      <div className="cart-page-header">
        <div>
          <p className="eyebrow">Order Details</p>
          <h1>{order.orderNumber}</h1>
          <p className="order-date">Placed on {formatOrderTimestamp(order.createdAt)}</p>
        </div>
        <div className="order-header-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={retryLoad}>
            Refresh status
          </button>
          <Link className="btn btn-secondary btn-sm" to="/orders">
            All orders
          </Link>
        </div>
      </div>

      <div className="order-status-strip">
        <div className="order-status-pill-group">
          <span className="order-status-label">Fulfillment:</span>
          <Badge variant={getOrderStatusBadgeVariant(order.orderStatus)}>
            {formatOrderStatusLabel(order.orderStatus)}
          </Badge>
        </div>
        <div className="order-status-pill-group">
          <span className="order-status-label">Payment:</span>
          <Badge variant={getPaymentStatusBadgeVariant(order.paymentStatus)}>
            {formatPaymentStatusLabel(order.paymentStatus)}
          </Badge>
        </div>
      </div>

      <p className="order-payment-status-note" role="status">
        {getSimulationStatusMessage(order.paymentStatus)}
      </p>

      {order.orderStatus === 'PENDING_PAYMENT' && order.paymentStatus !== 'SIMULATED_SUCCEEDED' ? (
        <div className="order-payment-cta-row">
          <Link className="btn btn-primary" to={`/orders/${order.id}/payment`}>
            {order.paymentStatus === 'NOT_STARTED'
              ? 'Continue to payment'
              : order.paymentStatus === 'SIMULATED_PROCESSING'
                ? 'View payment status'
                : 'Retry payment'}
          </Link>
        </div>
      ) : null}

      <div className="order-detail-grid">
        <section className="order-section-card" aria-labelledby="order-items-heading">
          <h2 id="order-items-heading">Items ordered</h2>
          <ul className="order-items-snapshot-list">
            {order.items.map((item) => (
              <li key={item.foodId} className="order-snapshot-item">
                <div className="cart-item-thumb">
                  <FoodImage imageKey={item.imageKey} alt={item.name} width={120} height={90} />
                </div>
                <div className="order-snapshot-info">
                  <h3>{item.name}</h3>
                  <p>
                    {item.quantity} × <Price paise={item.unitPricePaise} />
                  </p>
                </div>
                <div className="order-snapshot-total">
                  <Price paise={item.lineTotalPaise} />
                </div>
              </li>
            ))}
          </ul>

          <dl className="summary-lines">
            <div className="summary-line">
              <dt>Subtotal</dt>
              <dd>
                <Price paise={order.pricing.subtotalPaise} />
              </dd>
            </div>
            <div className="summary-line">
              <dt>Delivery fee</dt>
              <dd>
                <Price paise={order.pricing.deliveryFeePaise} />
              </dd>
            </div>
            <div className="summary-line">
              <dt>Taxes</dt>
              <dd>
                <Price paise={order.pricing.taxPaise} />
              </dd>
            </div>
            <div className="summary-line">
              <dt>Discount</dt>
              <dd>
                <Price paise={order.pricing.discountPaise} />
              </dd>
            </div>
            <div className="summary-line summary-total">
              <dt>Total ({order.currency})</dt>
              <dd>
                <Price paise={order.pricing.totalPaise} />
              </dd>
            </div>
          </dl>
        </section>

        <div className="page-stack">
          <section className="order-section-card" aria-labelledby="delivery-snapshot-heading">
            <h2 id="delivery-snapshot-heading">Delivery snapshot</h2>
            <dl className="delivery-snapshot-list">
              <div>
                <dt>Recipient</dt>
                <dd>{order.deliveryAddress.recipientName}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{order.deliveryAddress.email}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>{order.deliveryAddress.phone}</dd>
              </div>
              <div>
                <dt>Address</dt>
                <dd>
                  {order.deliveryAddress.addressLine1}
                  {order.deliveryAddress.addressLine2
                    ? `, ${order.deliveryAddress.addressLine2}`
                    : ''}
                  <br />
                  {order.deliveryAddress.city}, {order.deliveryAddress.state}{' '}
                  {order.deliveryAddress.postalCode}
                </dd>
              </div>
              {order.deliveryAddress.instructions ? (
                <div>
                  <dt>Instructions</dt>
                  <dd>{order.deliveryAddress.instructions}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className="order-section-card" aria-labelledby="status-timeline-heading">
            <h2 id="status-timeline-heading">Status timeline</h2>
            <ol className="order-timeline">
              {order.statusHistory.map((entry, index) => (
                <li
                  key={`${entry.toStatus}-${entry.changedAt}-${index}`}
                  className="timeline-entry"
                >
                  <div className="timeline-entry-head">
                    <Badge variant={getOrderStatusBadgeVariant(entry.toStatus)}>
                      {formatOrderStatusLabel(entry.toStatus)}
                    </Badge>
                    <span className="timeline-time">{formatOrderTimestamp(entry.changedAt)}</span>
                  </div>
                  {entry.reason ? (
                    <p className="timeline-reason">
                      {formatOrderStatusReason(entry.reason, entry.actorRole)}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

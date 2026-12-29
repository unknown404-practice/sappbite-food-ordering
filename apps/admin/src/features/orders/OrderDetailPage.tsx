import {
  formatINR,
  formatOrderStatusReason,
  getAllowedAdminOrderTransitions,
  PAYMENT_RESOLVE_OUTCOMES,
  type OrderDto,
  type OrderPaymentHistoryData,
  type OrderStatus,
  type PaymentMethod,
  type PaymentResolveOutcome,
  type PaymentStatus,
} from '@sappbite/contracts';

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

function formatPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'SIMULATED_CARD':
      return 'Card';
    case 'SIMULATED_UPI':
      return 'UPI';
    case 'SIMULATED_WALLET':
      return 'Wallet';
  }
}
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  fetchAdminOrderDetail,
  fetchAdminOrderPaymentHistory,
  resolveAdminProcessingSimulation,
  updateAdminOrderStatus,
} from './admin-orders.api';

export function OrderDetailPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [history, setHistory] = useState<OrderPaymentHistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ orderId: string; message: string } | null>(null);
  const [actionError, setActionError] = useState<{ orderId: string; message: string } | null>(null);
  const [actionSuccess, setActionSuccess] = useState<{ orderId: string; message: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [resolveOutcome, setResolveOutcome] = useState<PaymentResolveOutcome>('APPROVE');
  const [resolveReason, setResolveReason] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const actionInFlightRef = useRef(false);

  const triggerReload = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadToken((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!orderId) {
      return;
    }
    const controller = new AbortController();

    Promise.all([
      fetchAdminOrderDetail(orderId, controller.signal),
      fetchAdminOrderPaymentHistory(orderId, controller.signal),
    ])
      .then(([orderData, historyData]) => {
        if (controller.signal.aborted) {
          return;
        }
        setOrder(orderData);
        setHistory(historyData);
        setError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setError({
          orderId,
          message: err instanceof Error ? err.message : 'Unable to load order details.',
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [orderId, reloadToken]);

  if (!orderId) {
    return (
      <div className="admin-error-panel" role="alert">
        <p>Missing order ID.</p>
      </div>
    );
  }

  const activeError = error?.orderId === orderId ? error.message : null;
  const activeActionError = actionError?.orderId === orderId ? actionError.message : null;
  const activeActionSuccess = actionSuccess?.orderId === orderId ? actionSuccess.message : null;

  if (loading || (!activeError && (!order || order.id !== orderId))) {
    return (
      <section className="admin-page" aria-busy="true">
        <p>Loading order details...</p>
      </section>
    );
  }

  if (activeError || !order || order.id !== orderId) {
    return (
      <div className="admin-error-panel" role="alert">
        <p>{activeError ?? 'Order not found.'}</p>
        <button type="button" className="btn-secondary" onClick={triggerReload}>
          Retry
        </button>
      </div>
    );
  }

  const allowedTransitions = getAllowedAdminOrderTransitions(
    order.orderStatus,
    order.paymentStatus,
  );
  const processingAttempt =
    history?.attempts.find((attempt) => attempt.status === 'SIMULATED_PROCESSING') ?? null;

  async function handleStatusTransition(nextStatus: OrderStatus) {
    if (!order || actionInFlightRef.current) {
      return;
    }
    actionInFlightRef.current = true;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const trimmedReason = statusReason.trim();
      const updated = await updateAdminOrderStatus(
        order.id,
        nextStatus,
        trimmedReason ? trimmedReason : undefined,
      );
      setOrder(updated);
      setStatusReason('');
      setConfirmingCancel(false);
      setActionSuccess({
        orderId: order.id,
        message: `Order status updated to ${updated.orderStatus}.`,
      });
    } catch (err: unknown) {
      setActionError({
        orderId: order.id,
        message: err instanceof Error ? err.message : 'Unable to update order status.',
      });
    } finally {
      actionInFlightRef.current = false;
      setBusy(false);
    }
  }

  async function handleResolveProcessing() {
    if (!processingAttempt || !order || actionInFlightRef.current) {
      return;
    }
    actionInFlightRef.current = true;
    setBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const result = await resolveAdminProcessingSimulation(
        processingAttempt.id,
        resolveOutcome,
        resolveReason,
      );
      setOrder(result.order);
      try {
        const refreshedHistory = await fetchAdminOrderPaymentHistory(order.id);
        setHistory(refreshedHistory);
      } catch {
        setHistory((prev) => ({
          orderId: result.order.id,
          orderNumber: result.order.orderNumber,
          orderStatus: result.order.orderStatus,
          paymentStatus: result.order.paymentStatus,
          isPaymentSimulated: true,
          paymentNotice: result.paymentNotice,
          attempts: prev
            ? prev.attempts.map((a) => (a.id === result.attempt.id ? result.attempt : a))
            : [result.attempt],
          events: [...result.events, ...(prev?.events ?? [])],
        }));
      }
      setResolveReason('');
      setActionSuccess({
        orderId: order.id,
        message: `Resolved payment (${result.attempt.attemptReference}) as ${formatPaymentStatusLabel(result.attempt.status)}.`,
      });
    } catch (err: unknown) {
      setActionError({
        orderId: order.id,
        message: err instanceof Error ? err.message : 'Unable to resolve payment.',
      });
    } finally {
      actionInFlightRef.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="admin-page" aria-labelledby="admin-order-detail-heading">
      <div className="admin-page-header">
        <div>
          <p className="eyebrow">Order Inspection & Fulfillment</p>
          <h1 id="admin-order-detail-heading">{order.orderNumber}</h1>
          <p className="admin-subtitle">
            Created {new Date(order.createdAt).toLocaleString('en-IN')} · Currency: {order.currency}
          </p>
        </div>
        <div className="admin-page-actions">
          <Link className="btn-secondary" to="/orders">
            Back to Orders
          </Link>
        </div>
      </div>

      {activeActionError ? (
        <div className="admin-error-panel" role="alert">
          <p>{activeActionError}</p>
        </div>
      ) : null}

      {activeActionSuccess ? (
        <div className="admin-success-panel" role="status">
          <p>{activeActionSuccess}</p>
        </div>
      ) : null}

      <div className="order-admin-grid">
        <div className="card">
          <h2>Fulfillment Status</h2>
          <p>
            Current status:{' '}
            <span className={getStatusPillClass(order.orderStatus)}>{order.orderStatus}</span>
          </p>

          {order.orderStatus === 'PENDING_PAYMENT' ? (
            <p className="admin-subtitle">
              Fulfillment cannot start until payment is completed and confirmed.
            </p>
          ) : null}

          {allowedTransitions.length > 0 ? (
            <div className="admin-transition-controls">
              <div className="sim-resolver-controls">
                <label htmlFor="status-reason">Audit Reason (optional)</label>
                <input
                  id="status-reason"
                  type="text"
                  maxLength={240}
                  value={statusReason}
                  placeholder="Optional status transition note"
                  onChange={(e) => setStatusReason(e.target.value)}
                />
              </div>
              <div className="admin-transition-actions">
                {allowedTransitions.map((nextStatus) =>
                  nextStatus === 'CANCELLED' ? (
                    confirmingCancel ? (
                      <div key={nextStatus} className="admin-cancel-confirm" role="alert">
                        <span>Confirm order cancellation?</span>
                        <button
                          type="button"
                          className="btn-danger"
                          disabled={busy}
                          onClick={() => void handleStatusTransition('CANCELLED')}
                        >
                          Confirm Cancel
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={busy}
                          onClick={() => setConfirmingCancel(false)}
                        >
                          Keep Order
                        </button>
                      </div>
                    ) : (
                      <button
                        key={nextStatus}
                        type="button"
                        className="btn-danger"
                        disabled={busy}
                        onClick={() => setConfirmingCancel(true)}
                      >
                        Move to CANCELLED
                      </button>
                    )
                  ) : (
                    <button
                      key={nextStatus}
                      type="button"
                      className="btn-primary"
                      disabled={busy}
                      onClick={() => void handleStatusTransition(nextStatus)}
                    >
                      Move to {nextStatus}
                    </button>
                  ),
                )}
              </div>
            </div>
          ) : (
            <p className="admin-subtitle">No further fulfillment transitions available.</p>
          )}
        </div>

        <div className="card">
          <h2>Payment Details</h2>
          <dl className="admin-kv-list">
            <div>
              <dt>Payment Status</dt>
              <dd>
                <span className={getStatusPillClass(order.paymentStatus)}>
                  {formatPaymentStatusLabel(order.paymentStatus)}
                </span>
              </dd>
            </div>
            <div>
              <dt>Order Total</dt>
              <dd>{formatINR(order.pricing.totalPaise)}</dd>
            </div>
          </dl>

          {processingAttempt && order.orderStatus === 'PENDING_PAYMENT' ? (
            <div className="sim-resolver-box">
              <h3>Payment Resolution</h3>
              <p className="admin-subtitle">
                Resolve processing payment <strong>{processingAttempt.attemptReference}</strong>.
              </p>
              <div className="sim-resolver-controls">
                <label htmlFor="resolve-outcome">Outcome</label>
                <select
                  id="resolve-outcome"
                  value={resolveOutcome}
                  onChange={(e) => setResolveOutcome(e.target.value as PaymentResolveOutcome)}
                >
                  {PAYMENT_RESOLVE_OUTCOMES.map((outcome) => (
                    <option key={outcome} value={outcome}>
                      {outcome}
                    </option>
                  ))}
                </select>
                <label htmlFor="resolve-reason">Reason (optional)</label>
                <input
                  id="resolve-reason"
                  type="text"
                  maxLength={240}
                  value={resolveReason}
                  placeholder="Optional audit note"
                  onChange={(e) => setResolveReason(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => void handleResolveProcessing()}
                >
                  Resolve Processing Payment
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="card">
          <h2>Items & Immutable Pricing</h2>
          <ul className="admin-order-items">
            {order.items.map((item) => (
              <li key={item.foodId}>
                <span>
                  {item.quantity}× {item.name} ({formatINR(item.unitPricePaise)})
                </span>
                <strong>{formatINR(item.lineTotalPaise)}</strong>
              </li>
            ))}
          </ul>
          <dl className="admin-kv-list">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatINR(order.pricing.subtotalPaise)}</dd>
            </div>
            <div>
              <dt>Delivery Fee</dt>
              <dd>{formatINR(order.pricing.deliveryFeePaise)}</dd>
            </div>
            <div>
              <dt>Taxes</dt>
              <dd>{formatINR(order.pricing.taxPaise)}</dd>
            </div>
            <div>
              <dt>Total ({order.currency})</dt>
              <dd>
                <strong>{formatINR(order.pricing.totalPaise)}</strong>
              </dd>
            </div>
          </dl>
        </div>

        <div className="card">
          <h2>Customer Delivery Snapshot</h2>
          <dl className="admin-kv-list">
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
                , {order.deliveryAddress.city}, {order.deliveryAddress.state}{' '}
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
        </div>
      </div>

      <div className="card">
        <h2>Payment Attempts ({history?.attempts.length ?? 0})</h2>
        {!history || history.attempts.length === 0 ? (
          <p className="admin-subtitle">No payment attempts recorded yet.</p>
        ) : (
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Method</th>
                  <th>Outcome</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {history.attempts.map((attempt) => (
                  <tr key={attempt.id}>
                    <td>
                      <strong>{attempt.attemptReference}</strong>
                    </td>
                    <td>{formatPaymentMethodLabel(attempt.method)}</td>
                    <td>{attempt.scenario}</td>
                    <td>{formatINR(attempt.amountPaise)}</td>
                    <td>
                      <span className={getStatusPillClass(attempt.status)}>
                        {formatPaymentStatusLabel(attempt.status)}
                      </span>
                    </td>
                    <td>{new Date(attempt.createdAt).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Order Status History</h2>
        <ul className="admin-timeline">
          {order.statusHistory.map((entry, idx) => (
            <li key={`${entry.toStatus}-${entry.changedAt}-${idx}`}>
              <strong>{entry.toStatus}</strong> · {entry.actorRole} ·{' '}
              {new Date(entry.changedAt).toLocaleString('en-IN')}
              {entry.reason ? (
                <p className="admin-subtitle">
                  {formatOrderStatusReason(entry.reason, entry.actorRole)}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

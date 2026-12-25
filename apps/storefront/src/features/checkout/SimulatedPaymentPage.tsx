import {
  PAYMENT_METHODS,
  PAYMENT_SCENARIOS,
  SIMULATION_NOTICE,
  type OrderDto,
  type OrderPaymentHistoryData,
  type PaymentMethod,
  type PaymentScenario,
  type PaymentSimulationResultDto,
} from '@sappbite/contracts';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { ErrorState } from '../../components/ErrorState';
import { Price } from '../../components/Price';
import { Skeleton } from '../../components/Skeleton';
import { useToast } from '../../components/toast-context';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import {
  formatOrderStatusLabel,
  formatOrderTimestamp,
  formatPaymentMethodLabel,
  formatPaymentScenarioLabel,
  formatPaymentStatusLabel,
  getOrderStatusBadgeVariant,
  getPaymentStatusBadgeVariant,
} from '../orders/order-formatters';

export function SimulatedPaymentPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { showToast } = useToast();

  const [order, setOrder] = useState<OrderDto | null>(null);
  const [history, setHistory] = useState<OrderPaymentHistoryData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<{ orderId: string; message: string } | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);

  const [method, setMethod] = useState<PaymentMethod>('SIMULATED_CARD');
  const [scenario, setScenario] = useState<PaymentScenario>('APPROVE');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{ orderId: string; message: string } | null>(null);

  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const reloadFromServer = useCallback(() => {
    setStatus('loading');
    setError(null);
    setReloadSeq((seq) => seq + 1);
  }, []);

  useEffect(() => {
    idempotencyKeyRef.current = crypto.randomUUID();
    if (!orderId) {
      return;
    }

    const controller = new AbortController();
    void (async () => {
      try {
        const [orderData, historyData] = await Promise.all([
          apiRequest<OrderDto>(`/orders/${encodeURIComponent(orderId)}`, {
            auth: true,
            signal: controller.signal,
          }),
          apiRequest<OrderPaymentHistoryData>(
            `/orders/${encodeURIComponent(orderId)}/payment-history`,
            {
              auth: true,
              signal: controller.signal,
            },
          ),
        ]);
        if (controller.signal.aborted) {
          return;
        }
        setOrder(orderData);
        setHistory(historyData);
        setError(null);
        setStatus('ready');
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setError({
          orderId,
          message:
            err instanceof ApiClientError ? err.message : 'Unable to load payment simulation.',
        });
        setStatus('error');
      }
    })();

    return () => controller.abort();
  }, [orderId, reloadSeq]);

  if (!orderId) {
    return (
      <ErrorState
        title="Unable to load payment simulator"
        message="Missing order ID."
        onRetry={reloadFromServer}
      />
    );
  }

  const activeError = error?.orderId === orderId ? error.message : null;
  const activeSubmitError = submitError?.orderId === orderId ? submitError.message : null;

  if (status === 'loading' || (!activeError && (!order || order.id !== orderId))) {
    return (
      <section className="page-stack" aria-label="Loading simulated payment">
        <Skeleton width="16rem" height="2rem" />
        <Skeleton width="100%" height="12rem" />
      </section>
    );
  }

  if (activeError || !order || order.id !== orderId) {
    return (
      <ErrorState
        title="Unable to load payment simulator"
        message={activeError ?? 'Order not found.'}
        onRetry={reloadFromServer}
      />
    );
  }

  const latestAttempt = history?.attempts[0] ?? null;
  const isSucceeded =
    order.orderStatus !== 'PENDING_PAYMENT' && order.paymentStatus === 'SIMULATED_SUCCEEDED';
  const isProcessing = order.paymentStatus === 'SIMULATED_PROCESSING';
  const isOrderCancelled = order.orderStatus === 'CANCELLED';
  const canSimulate = order.orderStatus === 'PENDING_PAYMENT' && !isProcessing && !isSucceeded;

  const handleMethodChange = (nextMethod: PaymentMethod) => {
    idempotencyKeyRef.current = crypto.randomUUID();
    setMethod(nextMethod);
    setSubmitError(null);
  };

  const handleScenarioChange = (nextScenario: PaymentScenario) => {
    idempotencyKeyRef.current = crypto.randomUUID();
    setScenario(nextScenario);
    setSubmitError(null);
  };

  const handleSimulate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || !canSimulate) {
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await apiRequest<PaymentSimulationResultDto>('/payments/simulations', {
        method: 'POST',
        auth: true,
        body: {
          orderId: order.id,
          method,
          scenario,
          idempotencyKey: idempotencyKeyRef.current,
        },
      });

      setOrder(result.order);
      idempotencyKeyRef.current = crypto.randomUUID();
      try {
        // Refresh full payment history from API so reload state stays consistent
        const refreshedHistory = await apiRequest<OrderPaymentHistoryData>(
          `/orders/${encodeURIComponent(order.id)}/payment-history`,
          { auth: true },
        );
        setHistory(refreshedHistory);
      } catch {
        setHistory((prev) => ({
          orderId: result.order.id,
          orderNumber: result.order.orderNumber,
          orderStatus: result.order.orderStatus,
          paymentStatus: result.order.paymentStatus,
          isPaymentSimulated: true,
          paymentNotice: result.paymentNotice,
          attempts: [result.attempt, ...(prev?.attempts ?? [])],
          events: [...result.events, ...(prev?.events ?? [])],
        }));
      }

      if (result.attempt.status === 'SIMULATED_SUCCEEDED') {
        showToast('Demo payment successful — no money was moved.', 'success');
      } else if (result.attempt.status === 'SIMULATED_PROCESSING') {
        showToast('Simulated payment is processing pending admin resolution.', 'info');
      } else {
        showToast(
          `Simulated payment ended with ${formatPaymentStatusLabel(result.attempt.status)}.`,
          'error',
        );
      }
    } catch (err) {
      setSubmitError({
        orderId: order.id,
        message:
          err instanceof ApiClientError
            ? err.message
            : 'Unable to run payment simulation right now. Please try again.',
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="cart-page-header">
        <div>
          <p className="eyebrow">Step 2 of 2 — Internal Payment Simulator</p>
          <h1>Simulated Payment for {order.orderNumber}</h1>
        </div>
        <Link className="btn btn-secondary btn-sm" to={`/orders/${order.id}`}>
          View order details
        </Link>
      </div>

      <div className="sim-disclosure-box" role="note" aria-label="Simulation disclosure">
        <strong>{SIMULATION_NOTICE}</strong>
        <p>
          SappBite does not collect real card numbers, CVVs, UPI PINs, or bank credentials. This
          screen exercises internal application state transitions only.
        </p>
      </div>

      <div className="order-status-strip">
        <div className="order-status-pill-group">
          <span className="order-status-label">Order status:</span>
          <Badge variant={getOrderStatusBadgeVariant(order.orderStatus)}>
            {formatOrderStatusLabel(order.orderStatus)}
          </Badge>
        </div>
        <div className="order-status-pill-group">
          <span className="order-status-label">Payment (Simulated):</span>
          <Badge variant={getPaymentStatusBadgeVariant(order.paymentStatus)}>
            {formatPaymentStatusLabel(order.paymentStatus)}
          </Badge>
        </div>
      </div>

      <div className="checkout-layout">
        <div className="page-stack">
          {isSucceeded ? (
            <section
              className="sim-outcome-card sim-outcome-success"
              role="status"
              aria-live="polite"
            >
              <h2>Demo payment successful — no money was moved</h2>
              <p>
                Your order <strong>{order.orderNumber}</strong> is now{' '}
                <strong>{formatOrderStatusLabel(order.orderStatus)}</strong>.
                {latestAttempt ? ` Attempt reference: ${latestAttempt.attemptReference}.` : ''}
              </p>
              <div className="sim-outcome-actions">
                <Link className="btn btn-primary" to={`/orders/${order.id}`}>
                  Track order timeline
                </Link>
                <Link className="btn btn-secondary" to="/orders">
                  All orders
                </Link>
              </div>
            </section>
          ) : isOrderCancelled ? (
            <section
              className="sim-outcome-card sim-outcome-danger"
              role="status"
              aria-live="polite"
            >
              <h2>Order cancelled</h2>
              <p>
                This order was cancelled and is no longer eligible for simulated payment attempts.
              </p>
              <div className="sim-outcome-actions">
                <Link className="btn btn-primary" to="/menu">
                  Browse menu
                </Link>
              </div>
            </section>
          ) : isProcessing ? (
            <section
              className="sim-outcome-card sim-outcome-warning"
              role="status"
              aria-live="polite"
            >
              <h2>Simulated payment is processing</h2>
              <p>
                Your order is not confirmed yet. Fulfillment remains paused until an administrator
                resolves attempt <strong>{latestAttempt?.attemptReference ?? 'in progress'}</strong>{' '}
                using the authorized simulator resolver.
              </p>
              <div className="sim-outcome-actions">
                <Button variant="secondary" onClick={reloadFromServer}>
                  Refresh status from server
                </Button>
                <Link className="btn btn-ghost" to={`/orders/${order.id}`}>
                  View order details
                </Link>
              </div>
            </section>
          ) : (
            <>
              {latestAttempt && latestAttempt.status !== 'SIMULATED_PENDING' ? (
                <section
                  className="sim-outcome-card sim-outcome-danger"
                  role="status"
                  aria-live="polite"
                >
                  <h2>{formatPaymentStatusLabel(latestAttempt.status)} — Order is not confirmed</h2>
                  <p>
                    Attempt <strong>{latestAttempt.attemptReference}</strong> did not succeed. Your
                    order has been preserved as <strong>Pending payment</strong> so you can retry
                    below.
                  </p>
                </section>
              ) : null}

              <form className="checkout-form-card" onSubmit={(e) => void handleSimulate(e)}>
                <fieldset className="sim-fieldset">
                  <legend>1. Choose synthetic payment method (no credentials required)</legend>
                  <div className="sim-option-grid">
                    {PAYMENT_METHODS.map((item) => (
                      <label
                        key={item}
                        className={`sim-option-card ${method === item ? 'is-selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={item}
                          checked={method === item}
                          onChange={() => handleMethodChange(item)}
                        />
                        <span className="sim-option-title">{formatPaymentMethodLabel(item)}</span>
                        <span className="sim-option-hint">
                          Visual demo option only — no card, PIN, or account credentials collected.
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <fieldset className="sim-fieldset">
                  <legend>2. Select demo simulator scenario</legend>
                  <p className="sim-scenario-help">
                    Selecting an outcome below only exercises application logic for demonstration
                    and testing; it does not authorize a real payment.
                  </p>
                  <div className="sim-scenario-list">
                    {PAYMENT_SCENARIOS.map((item) => (
                      <label
                        key={item}
                        className={`sim-scenario-item ${scenario === item ? 'is-selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="paymentScenario"
                          value={item}
                          checked={scenario === item}
                          onChange={() => handleScenarioChange(item)}
                        />
                        <span>{formatPaymentScenarioLabel(item)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {activeSubmitError ? (
                  <p className="field-error" role="alert">
                    {activeSubmitError}
                  </p>
                ) : null}

                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Running simulation...' : 'Run simulated payment'}
                </Button>
              </form>
            </>
          )}

          {history && history.attempts.length > 0 ? (
            <section className="order-section-card" aria-labelledby="sim-history-heading">
              <h2 id="sim-history-heading">Persisted simulation attempts</h2>
              <ul className="sim-attempts-list">
                {history.attempts.map((attempt) => (
                  <li key={attempt.id} className="sim-attempt-row">
                    <div>
                      <strong>{attempt.attemptReference}</strong>
                      <p className="order-date">
                        {formatPaymentMethodLabel(attempt.method)} · Scenario: {attempt.scenario} ·{' '}
                        {formatOrderTimestamp(attempt.createdAt)}
                      </p>
                    </div>
                    <div className="sim-attempt-right">
                      <Price paise={attempt.amountPaise} />
                      <Badge variant={getPaymentStatusBadgeVariant(attempt.status)}>
                        {formatPaymentStatusLabel(attempt.status)}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="cart-summary-card" aria-label="Order summary">
          <h2>Order summary</h2>
          <p className="order-number">{order.orderNumber}</p>
          <ul className="checkout-items-list">
            {order.items.map((item) => (
              <li key={item.foodId} className="checkout-item-row">
                <span>
                  {item.quantity}× {item.name}
                </span>
                <Price paise={item.lineTotalPaise} />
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
        </aside>
      </div>
    </div>
  );
}

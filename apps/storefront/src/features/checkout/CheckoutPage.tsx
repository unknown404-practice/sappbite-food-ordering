import { createOrderRequestSchema, SIMULATION_NOTICE, type OrderDto } from '@sappbite/contracts';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { Input } from '../../components/Input';
import { Price } from '../../components/Price';
import { Skeleton } from '../../components/Skeleton';
import { useToast } from '../../components/toast-context';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { useAuth } from '../auth/auth-context';
import { useCart } from '../cart/cart-context';

interface DeliveryFormState {
  recipientName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  instructions: string;
}

type DeliveryFieldKey = keyof DeliveryFormState;

function mapServerFieldErrors(
  fields: Record<string, string[]> | undefined,
): Partial<Record<DeliveryFieldKey, string>> {
  if (!fields) {
    return {};
  }
  const next: Partial<Record<DeliveryFieldKey, string>> = {};
  for (const [key, messages] of Object.entries(fields)) {
    const normalizedKey = key.replace(/^deliveryAddress\./, '') as DeliveryFieldKey;
    const firstMessage = messages[0];
    if (firstMessage) {
      next[normalizedKey] = firstMessage;
    }
  }
  return next;
}

export function CheckoutPage() {
  const { user } = useAuth();
  const { cart, status, error, refreshCart } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState<DeliveryFormState>(() => ({
    recipientName: user?.name ?? '',
    email: user?.email ?? '',
    phone: user?.phone ?? '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    postalCode: '',
    instructions: '',
  }));

  const [fieldErrors, setFieldErrors] = useState<Partial<Record<DeliveryFieldKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const updateField = (field: DeliveryFieldKey, value: string) => {
    idempotencyKeyRef.current = crypto.randomUUID();
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
    setFormError(null);
  };

  if (status === 'loading' && !cart) {
    return (
      <section className="page-stack" aria-label="Loading checkout">
        <Skeleton width="14rem" height="2rem" />
        <Skeleton width="100%" height="12rem" />
      </section>
    );
  }

  if (status === 'error' && !cart) {
    return (
      <ErrorState
        title="Unable to load checkout"
        message={error ?? 'Please try again.'}
        onRetry={() => void refreshCart()}
      />
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <EmptyState
        title="Your cart is empty"
        description="Add dishes to your cart before entering delivery details."
        action={
          <Link className="btn btn-primary" to="/menu">
            Browse menu
          </Link>
        }
      />
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) {
      return;
    }
    setFormError(null);

    if (cart.hasUnavailableItems) {
      setFormError('Remove unavailable items from your cart before placing an order.');
      return;
    }

    const parsed = createOrderRequestSchema.safeParse({
      deliveryAddress: form,
    });

    if (!parsed.success) {
      const nextErrors: Partial<Record<DeliveryFieldKey, string>> = {};
      for (const issue of parsed.error.issues) {
        const rawKey = issue.path[issue.path.length - 1];
        if (typeof rawKey === 'string' && !(rawKey in nextErrors)) {
          nextErrors[rawKey as DeliveryFieldKey] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setFormError('Please correct the highlighted delivery details.');
      return;
    }

    submittingRef.current = true;
    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const order = await apiRequest<OrderDto>('/orders', {
        method: 'POST',
        auth: true,
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: parsed.data,
      });

      await refreshCart();
      showToast(`Order ${order.orderNumber} created.`, 'success');
      void navigate(`/orders/${order.id}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const mapped = mapServerFieldErrors(err.fields);
        if (Object.keys(mapped).length > 0) {
          setFieldErrors(mapped);
        }
        if (err.code === 'FOOD_UNAVAILABLE' || err.code === 'STALE_CART_ITEM') {
          void refreshCart();
        }
        setFormError(err.message);
      } else {
        setFormError('Unable to create your order right now. Please try again.');
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="page-stack">
      <div className="cart-page-header">
        <div>
          <p className="eyebrow">Step 1 of 2 — Delivery</p>
          <h1>Delivery details</h1>
        </div>
        <Link className="btn btn-ghost btn-sm" to="/cart">
          Back to cart
        </Link>
      </div>

      {cart.hasUnavailableItems ? (
        <div className="cart-notices" role="alert">
          <p>
            One or more items in your cart are currently unavailable.{' '}
            <Link to="/cart">Return to cart</Link> to update your selection.
          </p>
        </div>
      ) : null}

      <div className="checkout-layout">
        <form className="checkout-form-card" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <h2>Where should we deliver?</h2>

          {formError ? (
            <div className="form-alert" role="alert">
              {formError}
            </div>
          ) : null}

          <div className="checkout-form-grid">
            <Input
              label="Full name"
              name="recipientName"
              autoComplete="name"
              required
              value={form.recipientName}
              {...(fieldErrors.recipientName !== undefined
                ? { error: fieldErrors.recipientName }
                : {})}
              onChange={(e) => updateField('recipientName', e.target.value)}
            />
            <Input
              label="Email address"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={form.email}
              {...(fieldErrors.email !== undefined ? { error: fieldErrors.email } : {})}
              onChange={(e) => updateField('email', e.target.value)}
            />
            <Input
              label="Phone number"
              name="phone"
              type="tel"
              autoComplete="tel"
              placeholder="+91 98765 43210"
              hint="Include country code for international numbers (7–15 digits)."
              required
              value={form.phone}
              {...(fieldErrors.phone !== undefined ? { error: fieldErrors.phone } : {})}
              onChange={(e) => updateField('phone', e.target.value)}
            />
            <Input
              label="Postal code"
              name="postalCode"
              autoComplete="postal-code"
              required
              value={form.postalCode}
              {...(fieldErrors.postalCode !== undefined ? { error: fieldErrors.postalCode } : {})}
              onChange={(e) => updateField('postalCode', e.target.value)}
            />
          </div>

          <Input
            label="Address line 1"
            name="addressLine1"
            autoComplete="address-line1"
            placeholder="Street address, building, or house number"
            required
            value={form.addressLine1}
            {...(fieldErrors.addressLine1 !== undefined ? { error: fieldErrors.addressLine1 } : {})}
            onChange={(e) => updateField('addressLine1', e.target.value)}
          />

          <Input
            label="Address line 2 (optional)"
            name="addressLine2"
            autoComplete="address-line2"
            placeholder="Apartment, floor, or landmark"
            value={form.addressLine2}
            {...(fieldErrors.addressLine2 !== undefined ? { error: fieldErrors.addressLine2 } : {})}
            onChange={(e) => updateField('addressLine2', e.target.value)}
          />

          <div className="checkout-form-grid">
            <Input
              label="City / Locality"
              name="city"
              autoComplete="address-level2"
              required
              value={form.city}
              {...(fieldErrors.city !== undefined ? { error: fieldErrors.city } : {})}
              onChange={(e) => updateField('city', e.target.value)}
            />
            <Input
              label="State"
              name="state"
              autoComplete="address-level1"
              required
              value={form.state}
              {...(fieldErrors.state !== undefined ? { error: fieldErrors.state } : {})}
              onChange={(e) => updateField('state', e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="delivery-instructions">Delivery instructions (optional)</label>
            <textarea
              id="delivery-instructions"
              name="instructions"
              className={`input-control textarea-control ${fieldErrors.instructions ? 'input-control-error' : ''}`.trim()}
              rows={3}
              maxLength={300}
              placeholder="Gate code, drop-off preference, or call on arrival"
              value={form.instructions}
              aria-invalid={fieldErrors.instructions ? true : undefined}
              onChange={(e) => updateField('instructions', e.target.value)}
            />
            {fieldErrors.instructions ? (
              <p className="field-error" role="alert">
                {fieldErrors.instructions}
              </p>
            ) : null}
          </div>

          <div className="checkout-submit-row">
            <Button
              type="submit"
              variant="primary"
              fullWidth
              isLoading={isSubmitting}
              disabled={isSubmitting || cart.hasUnavailableItems}
            >
              Place pending order
            </Button>
          </div>
        </form>

        <aside className="cart-summary-card" aria-label="Checkout summary">
          <h2>Order summary</h2>

          <ul className="checkout-mini-items">
            {cart.items.map((item) => (
              <li key={item.foodId} className="checkout-mini-item">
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
                <Price paise={cart.pricing.subtotalPaise} />
              </dd>
            </div>
            <div className="summary-line">
              <dt>Delivery fee</dt>
              <dd>
                <Price paise={cart.pricing.deliveryFeePaise} />
              </dd>
            </div>
            <div className="summary-line">
              <dt>Taxes</dt>
              <dd>
                <Price paise={cart.pricing.taxPaise} />
              </dd>
            </div>
            <div className="summary-line summary-total">
              <dt>Total</dt>
              <dd>
                <Price paise={cart.pricing.totalPaise} />
              </dd>
            </div>
          </dl>

          <p className="sim-notice-box" role="note">
            {SIMULATION_NOTICE}
          </p>
        </aside>
      </div>
    </div>
  );
}

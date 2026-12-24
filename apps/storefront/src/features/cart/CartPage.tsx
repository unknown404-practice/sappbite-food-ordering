import { CART_MAX_ITEM_QUANTITY } from '@sappbite/contracts';
import { Link } from 'react-router-dom';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { FoodImage } from '../../components/FoodImage';
import { Price } from '../../components/Price';
import { Skeleton } from '../../components/Skeleton';
import { useToast } from '../../components/toast-context';
import { ApiClientError } from '../../lib/api-client';
import { useCart } from './cart-context';

export function CartPage() {
  const {
    cart,
    status,
    error,
    pendingFoodIds,
    isClearing,
    refreshCart,
    updateQuantity,
    removeItem,
    clearCart,
  } = useCart();
  const { showToast } = useToast();

  if (status === 'loading' && !cart) {
    return (
      <section className="page-stack" aria-label="Loading cart">
        <Skeleton width="12rem" height="2rem" />
        <Skeleton width="100%" height="8rem" />
        <Skeleton width="100%" height="8rem" />
      </section>
    );
  }

  if (status === 'error' && !cart) {
    return (
      <ErrorState
        title="Unable to load your cart"
        message={error ?? 'Please try again.'}
        onRetry={() => void refreshCart()}
      />
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="page-stack">
        {cart?.notices.length ? (
          <div className="cart-notices" role="status">
            {cart.notices.map((notice) => (
              <p key={`${notice.code}-${notice.foodId}`}>{notice.message}</p>
            ))}
          </div>
        ) : null}
        <EmptyState
          title="Your cart is empty"
          description="Explore our freshly prepared dishes and add your favorites to get started."
          action={
            <Link className="btn btn-primary" to="/menu">
              Browse menu
            </Link>
          }
        />
      </div>
    );
  }

  const taxPercentLabel = (cart.pricingPolicy.taxRateBps / 100).toFixed(
    cart.pricingPolicy.taxRateBps % 100 === 0 ? 0 : 2,
  );

  const handleStep = async (foodId: string, nextQuantity: number) => {
    try {
      await updateQuantity(foodId, nextQuantity);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Unable to update item quantity.',
        'error',
      );
    }
  };

  const handleRemove = async (foodId: string, name: string) => {
    try {
      await removeItem(foodId);
      showToast(`Removed ${name} from your cart.`, 'info');
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Unable to remove item from cart.',
        'error',
      );
    }
  };

  const handleClear = async () => {
    try {
      await clearCart();
      showToast('Cart cleared.', 'info');
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : 'Unable to clear cart.', 'error');
    }
  };

  return (
    <div className="page-stack">
      <div className="cart-page-header">
        <div>
          <p className="eyebrow">Your Order</p>
          <h1>Cart ({cart.itemCount})</h1>
        </div>
        <Button
          variant="ghost"
          size="sm"
          isLoading={isClearing}
          disabled={isClearing}
          onClick={() => void handleClear()}
        >
          Clear cart
        </Button>
      </div>

      {cart.notices.length > 0 ? (
        <div className="cart-notices" role="alert">
          {cart.notices.map((notice) => (
            <p key={`${notice.code}-${notice.foodId}`}>{notice.message}</p>
          ))}
        </div>
      ) : null}

      <div className="cart-layout">
        <ul className="cart-items-list" aria-label="Cart items">
          {cart.items.map((item) => {
            const isPending = pendingFoodIds.has(item.foodId) || isClearing;
            return (
              <li
                key={item.foodId}
                className={`cart-item-row ${!item.isAvailable ? 'cart-item-unavailable' : ''}`.trim()}
              >
                <div className="cart-item-thumb">
                  <FoodImage imageKey={item.imageKey} alt={item.name} width={160} height={120} />
                </div>

                <div className="cart-item-info">
                  <div className="cart-item-badges">
                    <Badge>{item.category}</Badge>
                    {!item.isAvailable ? <Badge variant="danger">Unavailable</Badge> : null}
                  </div>
                  <h2 className="cart-item-title">{item.name}</h2>
                  <p className="cart-item-unit">
                    Unit price: <Price paise={item.unitPricePaise} />
                  </p>
                </div>

                <div className="cart-item-controls">
                  <div className="qty-stepper">
                    <button
                      type="button"
                      className="qty-btn"
                      disabled={isPending || !item.isAvailable || item.quantity <= 1}
                      aria-label={`Decrease quantity of ${item.name}`}
                      onClick={() => void handleStep(item.foodId, item.quantity - 1)}
                    >
                      −
                    </button>
                    <span className="qty-value" aria-label={`Quantity of ${item.name}`}>
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      className="qty-btn"
                      disabled={
                        isPending || !item.isAvailable || item.quantity >= CART_MAX_ITEM_QUANTITY
                      }
                      aria-label={`Increase quantity of ${item.name}`}
                      onClick={() => void handleStep(item.foodId, item.quantity + 1)}
                    >
                      +
                    </button>
                  </div>

                  <div className="cart-item-line-total">
                    <Price paise={item.lineTotalPaise} />
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isPending}
                    aria-label={`Remove ${item.name}`}
                    onClick={() => void handleRemove(item.foodId, item.name)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>

        <aside className="cart-summary-card" aria-label="Order summary">
          <h2>Order summary</h2>

          <dl className="summary-lines">
            <div className="summary-line">
              <dt>Subtotal</dt>
              <dd>
                <Price paise={cart.pricing.subtotalPaise} />
              </dd>
            </div>
            <div className="summary-line">
              <dt>
                Delivery fee (<Price paise={cart.pricingPolicy.deliveryFeePaise} /> policy)
              </dt>
              <dd>
                <Price paise={cart.pricing.deliveryFeePaise} />
              </dd>
            </div>
            <div className="summary-line">
              <dt>Taxes ({taxPercentLabel}% GST)</dt>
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

          {cart.hasUnavailableItems ? (
            <p className="summary-warning" role="alert">
              Remove unavailable items before proceeding to checkout.
            </p>
          ) : null}

          <div className="summary-actions">
            <Link className="btn btn-secondary btn-block" to="/menu">
              Add more dishes
            </Link>
            {cart.hasUnavailableItems || cart.pricing.totalPaise === 0 ? (
              <Button variant="primary" fullWidth disabled>
                Proceed to checkout
              </Button>
            ) : (
              <Link className="btn btn-primary btn-block" to="/checkout">
                Proceed to checkout
              </Link>
            )}
          </div>
          <p className="summary-policy-note">
            All prices and totals are calculated on the server in INR paise.
          </p>
        </aside>
      </div>
    </div>
  );
}

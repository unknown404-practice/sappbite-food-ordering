import {
  FOOD_CATEGORIES,
  type FoodCategory,
  type FoodDto,
  type FoodListData,
} from '@sappbite/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { ErrorState } from '../../components/ErrorState';
import { FoodCard } from '../../components/FoodCard';
import { FoodImage } from '../../components/FoodImage';
import { Price } from '../../components/Price';
import { FoodCardSkeleton } from '../../components/Skeleton';
import { useToast } from '../../components/toast-context';
import { Badge } from '../../components/Badge';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { useAuth } from '../auth/auth-context';
import { useCart } from '../cart/cart-context';

const CATEGORY_PREVIEW_IMAGE: Record<FoodCategory, string> = {
  Salad: '/assets/foods/salad-greek-garden.webp',
  Rolls: '/assets/foods/rolls-chicken-kathi.webp',
  Dessert: '/assets/foods/dessert-ripple-berry-gelato.webp',
  Pasta: '/assets/foods/pasta-arrabbiata-rigatoni.webp',
  Noodles: '/assets/foods/noodles-chicken-ramen.webp',
  Sandwich: '/assets/foods/sandwich-chicken-club.webp',
  Cake: '/assets/foods/cake-classic-tiramisu.webp',
  'Pure Veg': '/assets/foods/pureveg-paneer-tikka-bowl.webp',
};

export function HomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { status: authStatus, user } = useAuth();
  const { cart, addItem, pendingFoodIds } = useCart();
  const { showToast } = useToast();

  const [featured, setFeatured] = useState<FoodDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickViewFood, setQuickViewFood] = useState<FoodDto | null>(null);

  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const data = await apiRequest<FoodListData>('/foods?page=1&pageSize=6', {
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          return;
        }
        setFeatured(data.items);
        setError(null);
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setError(err instanceof ApiClientError ? err.message : 'Unable to load featured dishes.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, [reloadToken]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadToken((n) => n + 1);
  }, []);

  const handleAddToCart = async (food: FoodDto): Promise<boolean> => {
    if (authStatus === 'loading') {
      showToast('Checking your session, please try again in a moment.', 'info');
      return false;
    }
    if (authStatus !== 'authenticated') {
      showToast('Please sign in to add items to your cart.', 'info');
      void navigate('/login', { state: { from: `${location.pathname}${location.search}` } });
      return false;
    }
    if (user?.role !== 'customer') {
      showToast('Only customer accounts can maintain a shopping cart.', 'error');
      return false;
    }
    try {
      await addItem(food.id, 1);
      showToast(`Added ${food.name} to your cart.`, 'success');
      return true;
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Could not add item to cart.',
        'error',
      );
      return false;
    }
  };

  const quantityMap = new Map(cart?.items.map((item) => [item.foodId, item.quantity]) ?? []);

  return (
    <div className="page-stack">
      <section className="hero" aria-labelledby="hero-heading">
        <div className="hero-content">
          <p className="eyebrow">Freshly Prepared Daily</p>
          <h1 id="hero-heading">Honest kitchen craft, delivered warm to your table.</h1>
          <p className="hero-lead">
            Explore 32 curated dishes across 8 kitchen categories—from crisp garden bowls and flaky
            kathi rolls to slow-simmered pastas and patisserie desserts.
          </p>
          <div className="cta-row">
            <Link className="btn btn-primary btn-lg" to="/menu">
              Explore full menu
            </Link>
            <Link className="btn btn-secondary btn-lg" to="/cart">
              View cart
            </Link>
          </div>
        </div>
        <div className="hero-media" aria-hidden="true">
          <img
            src="/assets/foods/hero-bistro.webp"
            alt=""
            width="480"
            height="360"
            className="hero-visual-img"
          />
        </div>
      </section>

      <section className="section-block" aria-labelledby="categories-heading">
        <div className="section-header">
          <div>
            <p className="eyebrow">Browse by Category</p>
            <h2 id="categories-heading">Eight kitchens, one menu</h2>
          </div>
          <Link className="section-link" to="/menu">
            View all dishes →
          </Link>
        </div>

        <div className="category-grid">
          {FOOD_CATEGORIES.map((category) => (
            <Link
              key={category}
              to={`/menu?category=${encodeURIComponent(category)}`}
              className="category-tile"
            >
              <img
                src={CATEGORY_PREVIEW_IMAGE[category]}
                alt=""
                width="96"
                height="72"
                className="category-tile-img"
              />
              <span className="category-tile-label">{category}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section-block" aria-labelledby="featured-heading">
        <div className="section-header">
          <div>
            <p className="eyebrow">Chef&apos;s Selection</p>
            <h2 id="featured-heading">Popular on the menu</h2>
          </div>
          <Link className="section-link" to="/menu">
            Full menu →
          </Link>
        </div>

        {loading ? (
          <div className="food-grid">
            {Array.from({ length: 6 }, (_, idx) => (
              <FoodCardSkeleton key={idx} />
            ))}
          </div>
        ) : error ? (
          <ErrorState
            title="Could not load featured dishes"
            message={error}
            onRetry={handleRetry}
          />
        ) : featured.length === 0 ? (
          <p className="muted-copy">No dishes are currently listed.</p>
        ) : (
          <div className="food-grid">
            {featured.map((food) => (
              <FoodCard
                key={food.id}
                food={food}
                onAddToCart={(selected) => void handleAddToCart(selected)}
                onQuickView={setQuickViewFood}
                isAdding={pendingFoodIds.has(food.id)}
                cartQuantity={quantityMap.get(food.id) ?? 0}
              />
            ))}
          </div>
        )}
      </section>

      <Dialog
        open={quickViewFood !== null}
        onClose={() => setQuickViewFood(null)}
        title={quickViewFood?.name ?? 'Dish details'}
        footer={
          quickViewFood ? (
            <div className="dialog-actions">
              <Button variant="secondary" onClick={() => setQuickViewFood(null)}>
                Close
              </Button>
              <Button
                variant="primary"
                disabled={
                  !quickViewFood.isAvailable ||
                  !quickViewFood.isActive ||
                  pendingFoodIds.has(quickViewFood.id)
                }
                isLoading={pendingFoodIds.has(quickViewFood.id)}
                onClick={() => {
                  const target = quickViewFood;
                  void handleAddToCart(target).then((ok) => {
                    if (ok) {
                      setQuickViewFood(null);
                    }
                  });
                }}
              >
                {quickViewFood.isAvailable ? 'Add to cart' : 'Unavailable'}
              </Button>
            </div>
          ) : null
        }
      >
        {quickViewFood ? (
          <div className="quick-view-body">
            <FoodImage imageKey={quickViewFood.imageKey} alt={quickViewFood.name} />
            <div className="quick-view-meta">
              <Badge>{quickViewFood.category}</Badge>
              <Badge variant={quickViewFood.isAvailable ? 'success' : 'danger'}>
                {quickViewFood.isAvailable ? 'Available' : 'Unavailable'}
              </Badge>
            </div>
            <p className="quick-view-desc">{quickViewFood.description}</p>
            <p className="quick-view-price">
              <Price paise={quickViewFood.pricePaise} />
            </p>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

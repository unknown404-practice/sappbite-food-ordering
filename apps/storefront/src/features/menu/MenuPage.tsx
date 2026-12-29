import {
  CART_MAX_ITEM_QUANTITY,
  FOOD_CATEGORIES,
  type FoodCategory,
  type FoodDto,
  type FoodListData,
  type PaginationMeta,
} from '@sappbite/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { FoodCard } from '../../components/FoodCard';
import { FoodImage } from '../../components/FoodImage';
import { Price } from '../../components/Price';
import { FoodCardSkeleton } from '../../components/Skeleton';
import { useToast } from '../../components/toast-context';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { useAuth } from '../auth/auth-context';
import { useCart } from '../cart/cart-context';

const MENU_PAGE_SIZE = 12;

function parseCategoryParam(raw: string | null): FoodCategory | '' {
  if (!raw) {
    return '';
  }
  return (FOOD_CATEGORIES as readonly string[]).includes(raw) ? (raw as FoodCategory) : '';
}

export function MenuPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { status: authStatus, user } = useAuth();
  const { cart, addItem, pendingFoodIds } = useCart();
  const { showToast } = useToast();

  const activeCategory = parseCategoryParam(searchParams.get('category'));
  const activeSearch = searchParams.get('search')?.trim() ?? '';
  const availableOnly = searchParams.get('available') === 'true';

  const [searchInput, setSearchInput] = useState(activeSearch);
  const [prevActiveSearch, setPrevActiveSearch] = useState(activeSearch);
  const [items, setItems] = useState<FoodDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quickViewFood, setQuickViewFood] = useState<FoodDto | null>(null);
  const [quickViewQty, setQuickViewQty] = useState(1);

  const requestSeqRef = useRef(0);

  if (activeSearch !== prevActiveSearch) {
    setPrevActiveSearch(activeSearch);
    setSearchInput(activeSearch);
  }

  const buildQueryString = useCallback(
    (page: number) => {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', String(MENU_PAGE_SIZE));
      if (activeCategory) {
        params.set('category', activeCategory);
      }
      if (activeSearch) {
        params.set('search', activeSearch);
      }
      if (availableOnly) {
        params.set('available', 'true');
      }
      return params.toString();
    },
    [activeCategory, activeSearch, availableOnly],
  );

  const initialQueryString = buildQueryString(1);
  const [prevQueryString, setPrevQueryString] = useState(initialQueryString);
  if (initialQueryString !== prevQueryString) {
    setPrevQueryString(initialQueryString);
    setLoading(true);
    setError(null);
  }

  const fetchFoods = useCallback(
    async (page: number, append: boolean) => {
      const seq = ++requestSeqRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const data = await apiRequest<FoodListData>(`/foods?${buildQueryString(page)}`);
        if (requestSeqRef.current !== seq) {
          return;
        }
        setItems((prev) => {
          if (!append) {
            return data.items;
          }
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...data.items.filter((item) => !seen.has(item.id))];
        });
        setPagination(data.pagination);
      } catch (err) {
        if (requestSeqRef.current !== seq) {
          return;
        }
        setError(err instanceof ApiClientError ? err.message : 'Unable to load menu items.');
      } finally {
        if (requestSeqRef.current === seq) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [buildQueryString],
  );

  useEffect(() => {
    const controller = new AbortController();
    const seq = ++requestSeqRef.current;
    void (async () => {
      try {
        const data = await apiRequest<FoodListData>(`/foods?${buildQueryString(1)}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted || requestSeqRef.current !== seq) {
          return;
        }
        setItems(data.items);
        setPagination(data.pagination);
        setError(null);
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError') ||
          requestSeqRef.current !== seq
        ) {
          return;
        }
        setError(err instanceof ApiClientError ? err.message : 'Unable to load menu items.');
      } finally {
        if (!controller.signal.aborted && requestSeqRef.current === seq) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    })();
    return () => {
      controller.abort();
    };
  }, [buildQueryString]);

  const updateFilters = (next: {
    category?: FoodCategory | '';
    search?: string;
    availableOnly?: boolean;
  }) => {
    const params = new URLSearchParams(searchParams);

    if (next.category !== undefined) {
      if (next.category) {
        params.set('category', next.category);
      } else {
        params.delete('category');
      }
    }

    if (next.search !== undefined) {
      const trimmed = next.search.trim();
      if (trimmed) {
        params.set('search', trimmed);
      } else {
        params.delete('search');
      }
    }

    if (next.availableOnly !== undefined) {
      if (next.availableOnly) {
        params.set('available', 'true');
      } else {
        params.delete('available');
      }
    }

    if (params.toString() === searchParams.toString()) {
      return;
    }

    setLoading(true);
    setError(null);
    setSearchParams(params);
  };

  const handleAddToCart = async (food: FoodDto, quantity = 1) => {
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
      await addItem(food.id, quantity);
      showToast(`Added ${quantity} × ${food.name} to your cart.`, 'success');
      return true;
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Could not add item to cart.',
        'error',
      );
      return false;
    }
  };

  const openQuickView = (food: FoodDto) => {
    setQuickViewQty(1);
    setQuickViewFood(food);
  };

  const quantityMap = new Map(cart?.items.map((item) => [item.foodId, item.quantity]) ?? []);

  return (
    <div className="page-stack">
      <section className="menu-header-panel" aria-labelledby="menu-heading">
        <div>
          <p className="eyebrow">SappBite Kitchen</p>
          <h1 id="menu-heading">Menu</h1>
          <p className="muted-copy">
            Freshly prepared dishes with live kitchen availability and transparent INR pricing.
          </p>
        </div>

        <form
          className="menu-search-form"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            updateFilters({ search: searchInput });
          }}
        >
          <label className="sr-only" htmlFor="menu-search-input">
            Search dishes
          </label>
          <input
            id="menu-search-input"
            type="search"
            className="input-control"
            placeholder="Search dishes, e.g. paneer, pasta, salad…"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            maxLength={100}
          />
          <Button type="submit" variant="primary">
            Search
          </Button>
          {activeSearch ? (
            <Button
              variant="ghost"
              onClick={() => {
                setSearchInput('');
                updateFilters({ search: '' });
              }}
            >
              Clear
            </Button>
          ) : null}
        </form>
      </section>

      <section className="menu-filters" aria-label="Menu filters">
        <div className="category-pills" role="group" aria-label="Food categories">
          <button
            type="button"
            className={`filter-pill ${activeCategory === '' ? 'filter-pill-active' : ''}`}
            onClick={() => updateFilters({ category: '' })}
          >
            All
          </button>
          {FOOD_CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              className={`filter-pill ${activeCategory === category ? 'filter-pill-active' : ''}`}
              onClick={() => updateFilters({ category })}
            >
              {category}
            </button>
          ))}
        </div>

        <label className="availability-toggle">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(event) => updateFilters({ availableOnly: event.target.checked })}
          />
          <span>Available only</span>
        </label>
      </section>

      {loading ? (
        <div className="food-grid" aria-label="Loading menu">
          {Array.from({ length: 6 }, (_, idx) => (
            <FoodCardSkeleton key={idx} />
          ))}
        </div>
      ) : error ? (
        <ErrorState
          title="Unable to load the menu"
          message={error}
          onRetry={() => void fetchFoods(1, false)}
        />
      ) : items.length === 0 ? (
        <EmptyState
          title="No dishes match your filters"
          description="Try clearing your search or choosing another category to explore the full kitchen menu."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSearchInput('');
                if (searchParams.toString() !== '') {
                  setLoading(true);
                  setError(null);
                  setSearchParams(new URLSearchParams());
                }
              }}
            >
              Reset all filters
            </Button>
          }
        />
      ) : (
        <>
          <div className="menu-results-meta">
            <span>
              Showing <strong>{items.length}</strong> of{' '}
              <strong>{pagination?.totalItems ?? items.length}</strong> dishes
            </span>
          </div>

          <div className="food-grid">
            {items.map((food) => (
              <FoodCard
                key={food.id}
                food={food}
                onAddToCart={(selected) => void handleAddToCart(selected, 1)}
                onQuickView={openQuickView}
                isAdding={pendingFoodIds.has(food.id)}
                cartQuantity={quantityMap.get(food.id) ?? 0}
              />
            ))}
          </div>

          {pagination?.hasNextPage ? (
            <div className="load-more-row">
              <Button
                variant="secondary"
                size="lg"
                isLoading={loadingMore}
                onClick={() => void fetchFoods(pagination.page + 1, true)}
              >
                {loadingMore ? 'Loading more dishes…' : 'Load more dishes'}
              </Button>
            </div>
          ) : null}
        </>
      )}

      <Dialog
        open={quickViewFood !== null}
        onClose={() => setQuickViewFood(null)}
        title={quickViewFood?.name ?? 'Dish details'}
        footer={
          quickViewFood ? (
            <div className="dialog-actions">
              <div className="qty-stepper" aria-label="Select quantity">
                <button
                  type="button"
                  className="qty-btn"
                  disabled={quickViewQty <= 1 || !quickViewFood.isAvailable}
                  onClick={() => setQuickViewQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                >
                  −
                </button>
                <span className="qty-value">{quickViewQty}</span>
                <button
                  type="button"
                  className="qty-btn"
                  disabled={quickViewQty >= CART_MAX_ITEM_QUANTITY || !quickViewFood.isAvailable}
                  onClick={() => setQuickViewQty((q) => Math.min(CART_MAX_ITEM_QUANTITY, q + 1))}
                  aria-label="Increase quantity"
                >
                  +
                </button>
              </div>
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
                  void handleAddToCart(target, quickViewQty).then((ok) => {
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

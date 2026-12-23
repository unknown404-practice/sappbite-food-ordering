import {
  FOOD_CATEGORIES,
  formatINR,
  type FoodCategory,
  type FoodDto,
  type PaginationMeta,
} from '@sappbite/contracts';
import { useEffect, useState } from 'react';
import { FoodImage } from '../../components/FoodImage';
import {
  deleteOrArchiveAdminFood,
  fetchAdminFoods,
  toggleAdminFoodAvailability,
} from './admin-foods.api';
import { ConfirmArchiveDialog } from './ConfirmArchiveDialog';
import { FoodFormModal } from './FoodFormModal';

const PAGE_SIZE = 10;

export function FoodsPage() {
  const [items, setItems] = useState<FoodDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<FoodCategory | ''>('');
  const [available, setAvailable] = useState<'all' | 'true' | 'false'>('all');
  const [active, setActive] = useState<'all' | 'true' | 'false'>('true');
  const [page, setPage] = useState(1);

  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingFood, setEditingFood] = useState<FoodDto | null>(null);

  const [confirmFood, setConfirmFood] = useState<FoodDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let redirectingPage = false;

    fetchAdminFoods({
      search,
      category,
      available,
      active,
      page,
      pageSize: PAGE_SIZE,
      signal: controller.signal,
    })
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        if (
          data.items.length === 0 &&
          data.pagination.totalPages > 0 &&
          page > data.pagination.totalPages
        ) {
          redirectingPage = true;
          setPage(data.pagination.totalPages);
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
        setError(err instanceof Error ? err.message : 'Unable to load food catalog.');
      })
      .finally(() => {
        if (!controller.signal.aborted && !redirectingPage) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [search, category, available, active, page, reloadToken]);

  function triggerReload() {
    setLoading(true);
    setError(null);
    setReloadToken((n) => n + 1);
  }

  async function handleToggleAvailability(food: FoodDto) {
    setTogglingId(food.id);
    setStatusMessage(null);
    setError(null);
    try {
      const updated = await toggleAdminFoodAvailability(food.id, !food.isAvailable);
      setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setStatusMessage(
        `${updated.name} is now ${updated.isAvailable ? 'available' : 'unavailable'}.`,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update availability.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmRemove() {
    if (!confirmFood) {
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deleteOrArchiveAdminFood(confirmFood.id);
      setConfirmFood(null);
      setStatusMessage(
        result.action === 'archived'
          ? `${result.food.name} was archived to preserve existing order history.`
          : `${result.food.name} was permanently removed from the catalog.`,
      );
      triggerReload();
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : 'Unable to remove food item.');
    } finally {
      setDeleting(false);
    }
  }

  function handleOpenCreate() {
    setEditingFood(null);
    setIsFormOpen(true);
  }

  function handleOpenEdit(food: FoodDto) {
    setEditingFood(food);
    setIsFormOpen(true);
  }

  function handleSaved(food: FoodDto, mode: 'created' | 'updated') {
    setIsFormOpen(false);
    setEditingFood(null);
    setStatusMessage(
      mode === 'created'
        ? `Created "${food.name}" (${formatINR(food.pricePaise)}).`
        : `Updated "${food.name}" (${formatINR(food.pricePaise)}).`,
    );
    triggerReload();
  }

  return (
    <section className="admin-page" aria-labelledby="foods-heading">
      <div className="admin-page-header">
        <div>
          <p className="eyebrow">Catalog Management</p>
          <h1 id="foods-heading">Food Items</h1>
          <p className="admin-subtitle">
            Create dishes, upload WebP-optimized photos, and control availability.
          </p>
        </div>
        <div className="admin-page-actions">
          <button type="button" className="submit-btn" onClick={handleOpenCreate}>
            + Add food item
          </button>
        </div>
      </div>

      {statusMessage ? (
        <div className="admin-success-banner" role="status">
          <span>{statusMessage}</span>
          <button
            type="button"
            className="banner-dismiss-btn"
            aria-label="Dismiss notification"
            onClick={() => setStatusMessage(null)}
          >
            ×
          </button>
        </div>
      ) : null}

      <div className="filters-bar" role="search" aria-label="Filter food items">
        <div className="form-field filter-search">
          <label htmlFor="filter-search">Search</label>
          <input
            id="filter-search"
            type="search"
            placeholder="Search by name, description, or slug..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className="form-field">
          <label htmlFor="filter-category">Category</label>
          <select
            id="filter-category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as FoodCategory | '');
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {FOOD_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="filter-available">Availability</label>
          <select
            id="filter-available"
            value={available}
            onChange={(e) => {
              setAvailable(e.target.value as 'all' | 'true' | 'false');
              setPage(1);
            }}
          >
            <option value="all">All</option>
            <option value="true">Available</option>
            <option value="false">Unavailable</option>
          </select>
        </div>

        <div className="form-field">
          <label htmlFor="filter-active">Status</label>
          <select
            id="filter-active"
            value={active}
            onChange={(e) => {
              setActive(e.target.value as 'all' | 'true' | 'false');
              setPage(1);
            }}
          >
            <option value="true">Active only</option>
            <option value="false">Archived only</option>
            <option value="all">All statuses</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="admin-loading-panel" role="status" aria-busy="true">
          Loading food catalog...
        </div>
      ) : error ? (
        <div className="admin-error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="btn-secondary" onClick={triggerReload}>
            Retry
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="admin-empty-panel">
          <h2>No food items found</h2>
          <p>Try adjusting your search or filters, or add a new dish to the menu.</p>
          <button type="button" className="submit-btn" onClick={handleOpenCreate}>
            Add food item
          </button>
        </div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="foods-table">
              <thead>
                <tr>
                  <th scope="col">Dish</th>
                  <th scope="col">Category</th>
                  <th scope="col">Price</th>
                  <th scope="col">Availability</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((food) => (
                  <tr key={food.id} className={food.isActive ? '' : 'row-archived'}>
                    <td>
                      <div className="table-dish-cell">
                        <div className="table-thumb">
                          <FoodImage
                            imageKey={food.imageKey}
                            alt={food.name}
                            width={80}
                            height={60}
                          />
                        </div>
                        <div>
                          <div className="table-dish-name">{food.name}</div>
                          <div className="table-dish-slug">{food.slug}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="category-pill">{food.category}</span>
                    </td>
                    <td className="price-cell">{formatINR(food.pricePaise)}</td>
                    <td>
                      <button
                        type="button"
                        className={`toggle-pill ${food.isAvailable ? 'toggle-on' : 'toggle-off'}`}
                        aria-pressed={food.isAvailable}
                        disabled={!food.isActive || togglingId === food.id}
                        onClick={() => void handleToggleAvailability(food)}
                      >
                        {togglingId === food.id
                          ? 'Updating...'
                          : food.isAvailable
                            ? 'Available'
                            : 'Unavailable'}
                      </button>
                    </td>
                    <td>
                      <span
                        className={`status-pill ${food.isActive ? 'status-active' : 'status-archived'}`}
                      >
                        {food.isActive ? 'Active' : 'Archived'}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => handleOpenEdit(food)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn-danger-outline btn-sm"
                          onClick={() => {
                            setDeleteError(null);
                            setConfirmFood(food);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pagination && pagination.totalPages > 1 ? (
            <nav className="pagination-bar" aria-label="Food catalog pagination">
              <span className="pagination-info">
                Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems} items)
              </span>
              <div className="pagination-controls">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={!pagination.hasPreviousPage}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={!pagination.hasNextPage}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </nav>
          ) : null}
        </>
      )}

      {isFormOpen ? (
        <FoodFormModal
          key={editingFood?.id ?? 'new'}
          editingFood={editingFood}
          onClose={() => {
            setIsFormOpen(false);
            setEditingFood(null);
          }}
          onSaved={handleSaved}
        />
      ) : null}

      <ConfirmArchiveDialog
        food={confirmFood}
        submitting={deleting}
        error={deleteError}
        onCancel={() => {
          setConfirmFood(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleConfirmRemove()}
      />
    </section>
  );
}

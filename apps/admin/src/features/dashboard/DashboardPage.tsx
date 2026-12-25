import { formatINR, type AdminDashboardSummary } from '@sappbite/contracts';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdminAuth } from '../auth/auth-context';
import { fetchAdminDashboard } from '../foods/admin-foods.api';

export function DashboardPage() {
  const { user, logout } = useAdminAuth();
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    fetchAdminDashboard(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) {
          return;
        }
        setSummary(data);
        setError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [reloadToken]);

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadToken((n) => n + 1);
  }

  return (
    <section className="admin-page" aria-labelledby="dashboard-heading">
      <div className="admin-page-header">
        <div>
          <p className="eyebrow">Authenticated Admin Workspace</p>
          <h1 id="dashboard-heading">Operations Dashboard</h1>
          <p className="admin-subtitle">
            Signed in as <strong>{user?.email}</strong> ({user?.role}).
          </p>
        </div>
        <div className="admin-page-actions">
          <Link className="btn-primary-link" to="/foods">
            Manage Food Catalog
          </Link>
          <Link className="btn-secondary" to="/orders">
            Manage Orders
          </Link>
          <button type="button" className="btn-secondary" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </div>

      {loading ? (
        <div className="stats-grid" aria-busy="true" aria-label="Loading dashboard summary">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="stat-card stat-card-skeleton">
              <div className="skeleton-line skeleton-short" />
              <div className="skeleton-line skeleton-tall" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="admin-error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="btn-secondary" onClick={handleRetry}>
            Retry
          </button>
        </div>
      ) : summary ? (
        <div className="stats-grid" aria-label="Catalog and operations summary">
          <article className="stat-card">
            <span className="stat-label">Active Menu Items</span>
            <strong className="stat-value">{summary.totalFoods}</strong>
            <span className="stat-hint">Across {summary.categoryCount} categories</span>
          </article>
          <article className="stat-card">
            <span className="stat-label">Available Now</span>
            <strong className="stat-value">{summary.availableFoods}</strong>
            <span className="stat-hint">{summary.unavailableFoods} temporarily unavailable</span>
          </article>
          <article className="stat-card">
            <span className="stat-label">Archived Items</span>
            <strong className="stat-value">{summary.archivedFoods}</strong>
            <span className="stat-hint">Preserved for order history</span>
          </article>
          <article className="stat-card">
            <span className="stat-label">Total Orders</span>
            <strong className="stat-value">{summary.totalOrders}</strong>
            <span className="stat-hint">{summary.pendingOrders} active in queue</span>
          </article>
          <article className="stat-card">
            <span className="stat-label">Simulated Revenue</span>
            <strong className="stat-value">{formatINR(summary.totalSimulatedRevenuePaise)}</strong>
            <span className="stat-hint">Demo only — no real money moved</span>
          </article>
          <article className="stat-card">
            <span className="stat-label">Active Customers</span>
            <strong className="stat-value">{summary.totalCustomers}</strong>
            <span className="stat-hint">Registered storefront accounts</span>
          </article>
        </div>
      ) : null}
    </section>
  );
}

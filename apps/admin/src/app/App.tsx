import { lazy, Suspense } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { AdminAuthProvider } from '../features/auth/AuthContext';
import { useAdminAuth } from '../features/auth/auth-context';
import { LoginPage } from '../features/auth/LoginPage';
import { RequireAdmin } from '../features/auth/RequireAdmin';
import { STOREFRONT_URL } from '../lib/env';
import { SappBiteMark } from '../components/SappBiteMark';

const RegisterPage = lazy(() =>
  import('../features/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const DashboardPage = lazy(() =>
  import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const FoodsPage = lazy(() =>
  import('../features/foods/FoodsPage').then((m) => ({ default: m.FoodsPage })),
);
const OrdersPage = lazy(() =>
  import('../features/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })),
);
const OrderDetailPage = lazy(() =>
  import('../features/orders/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })),
);

function AdminRouteFallback() {
  return (
    <section className="card" role="status" aria-live="polite">
      <p>Loading view…</p>
    </section>
  );
}

function NotFoundPage() {
  return (
    <section className="card" aria-labelledby="not-found-heading">
      <p className="eyebrow">404</p>
      <h1 id="not-found-heading">Admin page not found</h1>
      <p>Return to the dashboard or sign-in screen to access the admin console.</p>
      <Link className="link-btn" to="/dashboard">
        Go to dashboard
      </Link>
    </section>
  );
}

function AdminShell() {
  const { status, user, logout } = useAdminAuth();

  return (
    <div className="admin-shell">
      <a className="skip-link" href="#admin-main-content">
        Skip to main content
      </a>
      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-brand-group">
            <Link className="admin-brand" to="/dashboard">
              <SappBiteMark size={28} variant="badge" />
              <span>SappBite</span>
              <span className="admin-badge">Admin</span>
            </Link>

            {status === 'authenticated' && user ? (
              <nav className="admin-nav" aria-label="Admin navigation">
                <NavLink className="admin-nav-link" to="/dashboard">
                  Dashboard
                </NavLink>
                <NavLink className="admin-nav-link" to="/foods">
                  Foods
                </NavLink>
                <NavLink className="admin-nav-link" to="/orders">
                  Orders
                </NavLink>
              </nav>
            ) : null}
          </div>

          <div className="admin-header-actions">
            <a className="admin-portal-link" href={STOREFRONT_URL}>
              <span>Storefront</span>
              <svg
                className="admin-portal-icon"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                width="13"
                height="13"
              >
                <path
                  d="M4.5 11.5L11.5 4.5M11.5 4.5H6M11.5 4.5V10"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
            {status === 'authenticated' && user ? (
              <>
                <span className="admin-header-note">{user.email}</span>
                <button type="button" className="admin-logout-btn" onClick={() => void logout()}>
                  Sign out
                </button>
              </>
            ) : (
              <span className="admin-header-note">Protected Operations Console (v0.1.0)</span>
            )}
          </div>
        </div>
      </header>

      <main id="admin-main-content" className="admin-main" tabIndex={-1}>
        <Suspense fallback={<AdminRouteFallback />}>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/dashboard"
              element={
                <RequireAdmin>
                  <DashboardPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/foods"
              element={
                <RequireAdmin>
                  <FoodsPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/orders"
              element={
                <RequireAdmin>
                  <OrdersPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/orders/:orderId"
              element={
                <RequireAdmin>
                  <OrderDetailPage />
                </RequireAdmin>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </main>

      <footer className="admin-footer">SappBite Admin Console</footer>
    </div>
  );
}

export function App() {
  return (
    <AdminAuthProvider>
      <AdminShell />
    </AdminAuthProvider>
  );
}

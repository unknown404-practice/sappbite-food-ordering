import { SIMULATION_NOTICE } from '@sappbite/contracts';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { AdminAuthProvider } from '../features/auth/AuthContext';
import { useAdminAuth } from '../features/auth/auth-context';
import { LoginPage } from '../features/auth/LoginPage';
import { RequireAdmin } from '../features/auth/RequireAdmin';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { FoodsPage } from '../features/foods/FoodsPage';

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
      <div className="sim-banner" role="note">
        {SIMULATION_NOTICE}
      </div>

      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-brand-group">
            <Link className="admin-brand" to="/dashboard">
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
              </nav>
            ) : null}
          </div>

          <div className="admin-header-actions">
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

      <main className="admin-main">
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/login" element={<LoginPage />} />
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
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="admin-footer">
        SappBite Admin Console — internal synthetic payments only, no real money moves.
      </footer>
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

import { SIMULATION_NOTICE } from '@sappbite/contracts';
import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthContext';
import { useAuth } from '../features/auth/auth-context';
import { LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { RequireAuth } from '../features/auth/RequireAuth';
import { API_BASE_URL } from '../lib/env';

function HomePage() {
  return (
    <>
      <section className="hero" aria-labelledby="hero-heading">
        <p className="eyebrow">Day 1 Foundation Shell</p>
        <h1 id="hero-heading">Fresh ordering, built cleanly from the ground up.</h1>
        <p>
          This is the customer storefront workspace for SappBite. It is connected to the shared
          contract package and route foundation while catalog, authentication, cart, ordering, and
          synthetic checkout arrive in Days 2–7.
        </p>
        <div className="cta-row">
          <Link className="btn btn-primary" to="/menu">
            View menu route
          </Link>
          <Link className="btn btn-secondary" to="/orders">
            View orders route
          </Link>
        </div>
        <p className="endpoint-note">
          Configured API base URL: <code>{API_BASE_URL}</code>
        </p>
      </section>

      <section className="status-grid" aria-label="Module roadmap status">
        <article className="status-card">
          <span className="badge badge-ready">Day 1 Ready</span>
          <h2>Monorepo &amp; Shell</h2>
          <p>Shared Zod contracts, Express 5 health API, storefront shell, and strict tooling.</p>
        </article>
        <article className="status-card">
          <span className="badge">Scheduled Day 2–5</span>
          <h2>Menu &amp; Cart</h2>
          <p>
            MongoDB catalog (32 dishes across 8 categories) and server-backed authenticated cart.
          </p>
        </article>
        <article className="status-card">
          <span className="badge">Scheduled Day 6–7</span>
          <h2>Orders &amp; Simulator</h2>
          <p>Immutable INR paise orders paired with the internal synthetic payment simulator.</p>
        </article>
      </section>
    </>
  );
}

interface PlaceholderRouteProps {
  title: string;
  milestone: string;
  description: string;
}

function PlaceholderRoute({ title, milestone, description }: PlaceholderRouteProps) {
  return (
    <section className="route-panel" aria-labelledby="route-heading">
      <p className="eyebrow">{milestone}</p>
      <h1 id="route-heading">{title}</h1>
      <p>{description}</p>
      <Link className="btn btn-secondary" to="/">
        Back to home
      </Link>
    </section>
  );
}

function NotFoundPage() {
  return (
    <section className="route-panel" aria-labelledby="not-found-heading">
      <p className="eyebrow">404</p>
      <h1 id="not-found-heading">Page not found</h1>
      <p>The page you requested does not exist in the SappBite storefront.</p>
      <Link className="btn btn-primary" to="/">
        Return home
      </Link>
    </section>
  );
}

function StorefrontShell() {
  const { status, user, logout } = useAuth();

  return (
    <div className="site-shell">
      <div className="sim-banner" role="note">
        {SIMULATION_NOTICE}
      </div>

      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/">
            <span className="brand-mark">SappBite</span>
            <span className="brand-sub">Storefront</span>
          </Link>

          <nav className="nav-links" aria-label="Primary navigation">
            <NavLink className="nav-link" to="/" end>
              Home
            </NavLink>
            <NavLink className="nav-link" to="/menu">
              Menu
            </NavLink>
            <NavLink className="nav-link" to="/cart">
              Cart
            </NavLink>
            <NavLink className="nav-link" to="/orders">
              Orders
            </NavLink>
            {status === 'authenticated' && user ? (
              <div className="nav-auth-group">
                <span className="nav-user">{user.name}</span>
                <button type="button" className="nav-link nav-button" onClick={() => void logout()}>
                  Sign out
                </button>
              </div>
            ) : (
              <>
                <NavLink className="nav-link" to="/login">
                  Sign in
                </NavLink>
                <NavLink className="nav-link" to="/register">
                  Register
                </NavLink>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="main-content">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/menu"
            element={
              <PlaceholderRoute
                title="Menu"
                milestone="Scheduled: Day 2 & Day 5"
                description="Live menu browsing, search, and category filters will connect to GET /api/v1/foods once MongoDB models and seeding are implemented."
              />
            }
          />
          <Route
            path="/cart"
            element={
              <RequireAuth>
                <PlaceholderRoute
                  title="Cart"
                  milestone="Scheduled: Day 5"
                  description="The persistent server-backed cart will allow authenticated customers to manage quantities with server-authoritative INR pricing."
                />
              </RequireAuth>
            }
          />
          <Route
            path="/orders"
            element={
              <RequireAuth>
                <PlaceholderRoute
                  title="Orders"
                  milestone="Scheduled: Day 6 & Day 7"
                  description="Order history, delivery snapshots, and synthetic payment simulation results will appear here once order APIs and the internal simulator are built."
                />
              </RequireAuth>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <span>SappBite Customer Storefront (Foundation v0.1.0)</span>
          <span>Internal synthetic payments only — no money moves.</span>
        </div>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <StorefrontShell />
    </AuthProvider>
  );
}

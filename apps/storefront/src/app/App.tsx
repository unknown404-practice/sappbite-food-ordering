import { SIMULATION_NOTICE } from '@sappbite/contracts';
import { Link, Route, Routes } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { ToastProvider } from '../components/Toast';
import { AuthProvider } from '../features/auth/AuthContext';
import { LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { RequireAuth } from '../features/auth/RequireAuth';
import { CartProvider } from '../features/cart/CartContext';
import { CartPage } from '../features/cart/CartPage';
import { HomePage } from '../features/menu/HomePage';
import { MenuPage } from '../features/menu/MenuPage';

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
  return (
    <div className="site-shell">
      <div className="sim-banner" role="note">
        {SIMULATION_NOTICE}
      </div>

      <Header />

      <main className="main-content">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/menu" element={<MenuPage />} />
          <Route
            path="/cart"
            element={
              <RequireAuth>
                <CartPage />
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

      <Footer />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <CartProvider>
          <StorefrontShell />
        </CartProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

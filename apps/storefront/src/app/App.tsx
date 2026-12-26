import { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { ToastProvider } from '../components/Toast';
import { AuthProvider } from '../features/auth/AuthContext';
import { RequireAuth } from '../features/auth/RequireAuth';
import { CartProvider } from '../features/cart/CartContext';
import { HomePage } from '../features/menu/HomePage';
import { MenuPage } from '../features/menu/MenuPage';

const LoginPage = lazy(() =>
  import('../features/auth/AuthPages').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('../features/auth/AuthPages').then((m) => ({ default: m.RegisterPage })),
);
const CartPage = lazy(() =>
  import('../features/cart/CartPage').then((m) => ({ default: m.CartPage })),
);
const CheckoutPage = lazy(() =>
  import('../features/checkout/CheckoutPage').then((m) => ({ default: m.CheckoutPage })),
);
const SimulatedPaymentPage = lazy(() =>
  import('../features/checkout/SimulatedPaymentPage').then((m) => ({
    default: m.SimulatedPaymentPage,
  })),
);
const OrdersPage = lazy(() =>
  import('../features/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })),
);
const OrderDetailPage = lazy(() =>
  import('../features/orders/OrderDetailPage').then((m) => ({ default: m.OrderDetailPage })),
);

function RouteLoadingFallback() {
  return (
    <section className="route-panel" role="status" aria-live="polite">
      <p>Loading view…</p>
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
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <Header />

      <main id="main-content" className="main-content" tabIndex={-1}>
        <Suspense fallback={<RouteLoadingFallback />}>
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
              path="/checkout"
              element={
                <RequireAuth>
                  <CheckoutPage />
                </RequireAuth>
              }
            />
            <Route
              path="/orders"
              element={
                <RequireAuth>
                  <OrdersPage />
                </RequireAuth>
              }
            />
            <Route
              path="/orders/:orderId"
              element={
                <RequireAuth>
                  <OrderDetailPage />
                </RequireAuth>
              }
            />
            <Route
              path="/orders/:orderId/payment"
              element={
                <RequireAuth>
                  <SimulatedPaymentPage />
                </RequireAuth>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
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

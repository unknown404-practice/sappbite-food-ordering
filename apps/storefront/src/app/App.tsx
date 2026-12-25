import { Link, Route, Routes } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { ToastProvider } from '../components/Toast';
import { AuthProvider } from '../features/auth/AuthContext';
import { LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { RequireAuth } from '../features/auth/RequireAuth';
import { CartProvider } from '../features/cart/CartContext';
import { CartPage } from '../features/cart/CartPage';
import { CheckoutPage } from '../features/checkout/CheckoutPage';
import { SimulatedPaymentPage } from '../features/checkout/SimulatedPaymentPage';
import { HomePage } from '../features/menu/HomePage';
import { MenuPage } from '../features/menu/MenuPage';
import { OrderDetailPage } from '../features/orders/OrderDetailPage';
import { OrdersPage } from '../features/orders/OrdersPage';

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

import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../features/auth/auth-context';
import { useCart } from '../features/cart/cart-context';

export function Header() {
  const { status, user, logout } = useAuth();
  const { itemCount } = useCart();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const closeMenu = () => setMobileMenuOpen(false);

  return (
    <header className="site-header">
      <div className="header-inner">
        <div className="header-brand-row">
          <Link className="brand" to="/" onClick={closeMenu}>
            <span className="brand-mark">SappBite</span>
            <span className="brand-sub">Kitchen &amp; Table</span>
          </Link>

          <button
            type="button"
            className="nav-toggle"
            aria-expanded={mobileMenuOpen}
            aria-controls="primary-storefront-nav"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? '✕' : '☰'}
          </button>
        </div>

        <nav
          id="primary-storefront-nav"
          className={`nav-links ${mobileMenuOpen ? 'nav-links-open' : ''}`.trim()}
          aria-label="Primary navigation"
        >
          <NavLink className="nav-link" to="/" end onClick={closeMenu}>
            Home
          </NavLink>
          <NavLink className="nav-link" to="/menu" onClick={closeMenu}>
            Menu
          </NavLink>
          <NavLink className="nav-link nav-cart-link" to="/cart" onClick={closeMenu}>
            <span>Cart</span>
            <span className="cart-count-pill" aria-label={`${itemCount} items in cart`}>
              {itemCount}
            </span>
          </NavLink>
          <NavLink className="nav-link" to="/orders" onClick={closeMenu}>
            Orders
          </NavLink>

          {status === 'authenticated' && user ? (
            <div className="nav-auth-group">
              <span className="nav-user">{user.name}</span>
              <button
                type="button"
                className="nav-link nav-button"
                onClick={() => {
                  closeMenu();
                  void logout();
                }}
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="nav-auth-group">
              <NavLink className="nav-link" to="/login" onClick={closeMenu}>
                Sign in
              </NavLink>
              <NavLink className="nav-link" to="/register" onClick={closeMenu}>
                Register
              </NavLink>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}

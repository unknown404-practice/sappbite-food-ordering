import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <strong>SappBite Storefront</strong>
          <span>Freshly prepared dishes with transparent INR pricing.</span>
        </div>
        <nav className="footer-links" aria-label="Footer navigation">
          <Link to="/menu">Browse Menu</Link>
          <Link to="/cart">Your Cart</Link>
          <Link to="/orders">Orders</Link>
        </nav>
        <span className="footer-notice">
          Internal synthetic payments only — no money moves. Photographs via{' '}
          <a href="https://commons.wikimedia.org" target="_blank" rel="noreferrer">
            Wikimedia Commons
          </a>
          .
        </span>
      </div>
    </footer>
  );
}

import { Link } from 'react-router-dom';
import { SappBiteMark } from './SappBiteMark';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <div className="footer-brand-row">
            <SappBiteMark size={24} />
            <strong>SappBite Storefront</strong>
          </div>
          <span>Freshly prepared dishes with transparent INR pricing.</span>
        </div>
        <nav className="footer-links" aria-label="Footer navigation">
          <Link to="/menu">Browse Menu</Link>
          <Link to="/cart">Your Cart</Link>
          <Link to="/orders">Orders</Link>
        </nav>
      </div>
    </footer>
  );
}

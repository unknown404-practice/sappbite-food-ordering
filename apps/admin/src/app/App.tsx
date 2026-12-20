import { SIMULATION_NOTICE } from '@sappbite/contracts';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { API_BASE_URL } from '../lib/env';

function LoginPlaceholderPage() {
  return (
    <section className="card" aria-labelledby="login-heading">
      <p className="eyebrow">Day 1 Shell — Auth Pending Day 3</p>
      <h1 id="login-heading">Admin sign in</h1>
      <p>
        Admin authentication and role-based access control will connect to{' '}
        <code>POST /api/v1/auth/login</code> on Day 3. This placeholder does not accept or store
        credentials.
      </p>

      <form aria-label="Placeholder admin login form" onSubmit={(event) => event.preventDefault()}>
        <div className="field">
          <label htmlFor="admin-email">Email</label>
          <input
            id="admin-email"
            type="email"
            autoComplete="username"
            placeholder="Available on Day 3"
            disabled
          />
        </div>

        <div className="field">
          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            placeholder="Available on Day 3"
            disabled
          />
        </div>

        <button className="submit-btn" type="submit" disabled>
          Sign in unavailable until Day 3
        </button>
      </form>

      <div className="notice-box" role="status">
        API target: <code>{API_BASE_URL}</code>
      </div>
    </section>
  );
}

function NotFoundPage() {
  return (
    <section className="card" aria-labelledby="not-found-heading">
      <p className="eyebrow">404</p>
      <h1 id="not-found-heading">Admin page not found</h1>
      <p>Return to the sign-in screen to access the admin console once authentication is wired.</p>
      <Link className="link-btn" to="/login">
        Go to sign in
      </Link>
    </section>
  );
}

export function App() {
  return (
    <div className="admin-shell">
      <div className="sim-banner" role="note">
        {SIMULATION_NOTICE}
      </div>

      <header className="admin-header">
        <div className="admin-header-inner">
          <Link className="admin-brand" to="/login">
            <span>SappBite</span>
            <span className="admin-badge">Admin</span>
          </Link>
          <span className="admin-header-note">Protected Operations Console (v0.1.0)</span>
        </div>
      </header>

      <main className="admin-main">
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPlaceholderPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="admin-footer">
        SappBite Admin Console — internal synthetic payments only, no real money moves.
      </footer>
    </div>
  );
}

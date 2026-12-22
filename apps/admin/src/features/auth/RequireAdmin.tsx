import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAdminAuth } from './auth-context';

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { status, user } = useAdminAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <section className="card" aria-live="polite" aria-busy="true">
        <p className="eyebrow">Session Check</p>
        <h1>Verifying administrator session…</h1>
        <p>Please wait while we validate your access.</p>
      </section>
    );
  }

  if (status === 'forbidden') {
    return (
      <section className="card" aria-labelledby="forbidden-heading">
        <p className="eyebrow">403 — Access Denied</p>
        <h1 id="forbidden-heading">Administrator access required</h1>
        <p>
          This console is restricted to administrator accounts. Customer accounts cannot access
          operations or catalog management routes.
        </p>
        <Link className="link-btn" to="/login">
          Return to sign in
        </Link>
      </section>
    );
  }

  if (status !== 'authenticated' || user?.role !== 'admin') {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: `${location.pathname}${location.search}`,
          reason: 'auth_required',
        }}
      />
    );
  }

  return <>{children}</>;
}

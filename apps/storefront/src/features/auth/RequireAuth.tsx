import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './auth-context';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <section className="route-panel" aria-live="polite" aria-busy="true">
        <p className="eyebrow">Session Check</p>
        <h1>Verifying your session…</h1>
        <p>Please wait while we restore your account state.</p>
      </section>
    );
  }

  if (status !== 'authenticated') {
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

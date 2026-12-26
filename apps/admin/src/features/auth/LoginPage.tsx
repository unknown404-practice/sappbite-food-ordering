import { loginRequestSchema } from '@sappbite/contracts';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiClientError } from '../../lib/api-client';
import { SappBiteMark } from '../../components/SappBiteMark';
import { useAdminAuth } from './auth-context';

interface LocationState {
  from?: string;
  reason?: string;
}

function hasControlChars(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true;
    }
  }
  return false;
}

function getSafeRedirectTarget(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const candidate = (state as LocationState).from;
    if (
      typeof candidate === 'string' &&
      !hasControlChars(candidate) &&
      candidate.startsWith('/') &&
      !candidate.startsWith('//') &&
      !candidate.startsWith('/\\') &&
      !candidate.startsWith('/login') &&
      !candidate.startsWith('/register')
    ) {
      return candidate;
    }
  }
  return '/dashboard';
}

function mapZodFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : 'form';
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

export function LoginPage() {
  const { status, login } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const redirectTarget = getSafeRedirectTarget(state);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'authenticated') {
    return <Navigate to={redirectTarget} replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = loginRequestSchema.safeParse({ email, password });
    if (!parsed.success) {
      setFieldErrors(mapZodFieldErrors(parsed.error.issues));
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data);
      void navigate(redirectTarget, { replace: true });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setFormError(error.message);
        if (error.fields) {
          const nextFields: Record<string, string> = {};
          for (const [key, messages] of Object.entries(error.fields)) {
            if (messages[0]) nextFields[key] = messages[0];
          }
          setFieldErrors(nextFields);
        }
      } else {
        setFormError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="login-heading">
      <div className="admin-auth-lockup">
        <SappBiteMark size={30} />
        <span>SappBite</span>
      </div>
      <p className="eyebrow">Protected Operations Console</p>
      <h1 id="login-heading">Admin sign in</h1>
      <p>Sign in with your administrator account to manage foods, orders, and customer service.</p>

      {state?.reason === 'auth_required' && (
        <div className="auth-notice" role="status">
          Administrator sign-in is required to access that page.
        </div>
      )}

      {status === 'forbidden' && !formError && (
        <div className="auth-error" role="alert">
          Administrator access is required. Customer accounts cannot access this console.
        </div>
      )}

      {formError && (
        <div className="auth-error" role="alert">
          {formError}
        </div>
      )}

      <form aria-label="Admin login form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="field">
          <label htmlFor="admin-email">Email</label>
          <input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors['email'])}
            required
          />
          {fieldErrors['email'] && <p className="field-error">{fieldErrors['email']}</p>}
        </div>

        <div className="field">
          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors['password'])}
            required
          />
          {fieldErrors['password'] && <p className="field-error">{fieldErrors['password']}</p>}
        </div>

        <button className="submit-btn" type="submit" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="auth-footer-link">
        New to the operations team?{' '}
        <Link to="/register" state={state}>
          Create an admin account
        </Link>
      </p>
    </section>
  );
}

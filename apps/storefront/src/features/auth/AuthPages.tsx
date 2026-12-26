import { loginRequestSchema, registerRequestSchema } from '@sappbite/contracts';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiClientError } from '../../lib/api-client';
import { SappBiteMark } from '../../components/SappBiteMark';
import { useAuth } from './auth-context';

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
  return '/';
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
  const { status, login } = useAuth();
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
    <section className="auth-card" aria-labelledby="login-heading">
      <div className="auth-brand-lockup">
        <SappBiteMark size={32} />
        <span>SappBite</span>
      </div>
      <p className="eyebrow">Customer Account</p>
      <h1 id="login-heading">Sign in to SappBite</h1>
      <p className="auth-subtitle">
        Access your cart, checkout, and order history with a secure session.
      </p>

      {state?.reason === 'auth_required' && (
        <div className="auth-notice" role="status">
          Please sign in to access that page.
        </div>
      )}

      {formError && (
        <div className="auth-error" role="alert">
          {formError}
        </div>
      )}

      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="field">
          <label htmlFor="login-email">Email</label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors['email'])}
            required
          />
          {fieldErrors['email'] && <p className="field-error">{fieldErrors['email']}</p>}
        </div>

        <div className="field">
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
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

        <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="auth-footer-link">
        New to SappBite?{' '}
        <Link to="/register" state={state}>
          Create a customer account
        </Link>
      </p>
    </section>
  );
}

export function RegisterPage() {
  const { status, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const redirectTarget = getSafeRedirectTarget(state);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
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

    const payload = {
      name,
      email,
      password,
      ...(phone.trim() !== '' ? { phone: phone.trim() } : {}),
    };

    const parsed = registerRequestSchema.safeParse(payload);
    if (!parsed.success) {
      setFieldErrors(mapZodFieldErrors(parsed.error.issues));
      return;
    }

    setSubmitting(true);
    try {
      await register(parsed.data);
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
        setFormError('Unable to create your account right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-card" aria-labelledby="register-heading">
      <div className="auth-brand-lockup">
        <SappBiteMark size={32} />
        <span>SappBite</span>
      </div>
      <p className="eyebrow">Customer Registration</p>
      <h1 id="register-heading">Create your account</h1>
      <p className="auth-subtitle">
        Use at least 8 characters with uppercase, lowercase, and a number.
      </p>

      {formError && (
        <div className="auth-error" role="alert">
          {formError}
        </div>
      )}

      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="field">
          <label htmlFor="register-name">Full name</label>
          <input
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(fieldErrors['name'])}
            required
          />
          {fieldErrors['name'] && <p className="field-error">{fieldErrors['name']}</p>}
        </div>

        <div className="field">
          <label htmlFor="register-email">Email</label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors['email'])}
            required
          />
          {fieldErrors['email'] && <p className="field-error">{fieldErrors['email']}</p>}
        </div>

        <div className="field">
          <label htmlFor="register-phone">Phone (optional)</label>
          <input
            id="register-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            aria-invalid={Boolean(fieldErrors['phone'])}
          />
          {fieldErrors['phone'] && <p className="field-error">{fieldErrors['phone']}</p>}
        </div>

        <div className="field">
          <label htmlFor="register-password">Password</label>
          <input
            id="register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors['password'])}
            required
          />
          {fieldErrors['password'] && <p className="field-error">{fieldErrors['password']}</p>}
        </div>

        <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="auth-footer-link">
        Already have an account?{' '}
        <Link to="/login" state={state}>
          Sign in
        </Link>
      </p>
    </section>
  );
}

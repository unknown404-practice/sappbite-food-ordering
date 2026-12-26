import { adminRegisterRequestSchema } from '@sappbite/contracts';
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

export function RegisterPage() {
  const { status, register } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const redirectTarget = getSafeRedirectTarget(state);

  const [name, setName] = useState('');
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

    const parsed = adminRegisterRequestSchema.safeParse({ name, email, password });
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
        setFormError('Unable to create administrator account right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="card" aria-labelledby="register-heading">
      <div className="admin-auth-lockup">
        <SappBiteMark size={30} />
        <span>SappBite</span>
      </div>
      <p className="eyebrow">Operations Onboarding</p>
      <h1 id="register-heading">Create admin account</h1>
      <p>Register an administrator account to manage menu items, orders, and customer service.</p>

      {formError && (
        <div className="auth-error" role="alert">
          {formError}
        </div>
      )}

      <form
        aria-label="Admin registration form"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
      >
        <div className="field">
          <label htmlFor="admin-register-name">Full name</label>
          <input
            id="admin-register-name"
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
          <label htmlFor="admin-register-email">Email</label>
          <input
            id="admin-register-email"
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
          <label htmlFor="admin-register-password">Password</label>
          <input
            id="admin-register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors['password'])}
            aria-describedby="admin-register-password-hint"
            required
          />
          <p id="admin-register-password-hint" className="field-hint">
            Use at least 8 characters with uppercase, lowercase, and a number.
          </p>
          {fieldErrors['password'] && <p className="field-error">{fieldErrors['password']}</p>}
        </div>

        <button className="submit-btn" type="submit" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create admin account'}
        </button>
      </form>

      <p className="auth-footer-link">
        Already have an admin account?{' '}
        <Link to="/login" state={state}>
          Sign in
        </Link>
      </p>
    </section>
  );
}

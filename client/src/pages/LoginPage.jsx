import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthContext.js';
import { validateLogin } from '../lib/validation.js';
import TextField from '../components/TextField.jsx';
import AuthLayout from '../components/AuthLayout.jsx';
import Alert from '../components/Alert.jsx';
import ApiStatusBadge from '../components/ApiStatusBadge.jsx';

function messageFor(err) {
  if (err.code === 'RATE_LIMITED') return 'Too many attempts. Please try again later.';
  return err.message;
}

export default function LoginPage() {
  const { login, notice } = useAuth();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateLogin(form);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    setSubmitting(true);
    try {
      // On success the PublicOnly guard redirects to `next` or Browse.
      await login({ email: form.email.trim(), password: form.password });
    } catch (err) {
      setErrors(err.fields ?? {});
      setFormError(messageFor(err));
      setSubmitting(false);
    }
  }

  const next = searchParams.get('next');
  return (
    <AuthLayout
      title="Log in"
      subtitle="Welcome back. Log in to continue."
      footer={
        <>
          <p>
            New to Retrivo?{' '}
            <Link
              to={next ? `/register?next=${encodeURIComponent(next)}` : '/register'}
              className="font-medium text-brand-600 hover:underline"
            >
              Create an account
            </Link>
          </p>
          {/* {import.meta.env.DEV && <ApiStatusBadge />} */}
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Alert tone="info">{notice}</Alert>
        <Alert>{formError}</Alert>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={update('email')}
          error={errors.email}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          onChange={update('password')}
          error={errors.password}
        />
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-brand-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
        >
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </AuthLayout>
  );
}

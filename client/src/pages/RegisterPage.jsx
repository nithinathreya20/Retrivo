import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthContext.js';
import { validateRegister } from '../lib/validation.js';
import AuthLayout from '../components/AuthLayout.jsx';
import TextField from '../components/TextField.jsx';
import Alert from '../components/Alert.jsx';

function messageFor(err) {
  if (err.code === 'RATE_LIMITED') return 'Too many attempts. Please try again later.';
  if (err.code === 'VALIDATION_ERROR' || err.code === 'EMAIL_TAKEN') return null; // shown on fields
  return err.message;
}

export default function RegisterPage() {
  const { register } = useAuth();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (field) => (event) => setForm((f) => ({ ...f, [field]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateRegister(form);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    setSubmitting(true);
    try {
      // Only these three fields are sent; the server assigns the role (FR-06).
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password });
    } catch (err) {
      setErrors(err.fields ?? {});
      setFormError(messageFor(err));
      setSubmitting(false);
    }
  }

  const next = searchParams.get('next');
  return (
    <AuthLayout
      title="Create your account"
      subtitle="It takes a minute. Then report what you lost or found."
      footer={
        <p>
          Already registered?{' '}
          <Link
            to={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}
            className="font-medium text-brand-600 hover:underline"
          >
            Log in
          </Link>
        </p>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-3 sm:space-y-4">
        <Alert>{formError}</Alert>
        <TextField
          label="Full name"
          autoComplete="name"
          value={form.name}
          onChange={update('name')}
          error={errors.name}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={update('email')}
          error={errors.email}
          hint="Your campus email, if your institution requires it."
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={update('password')}
          error={errors.password}
          hint="At least 8 characters, with a letter and a number."
        />
        <TextField
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          value={form.confirmPassword}
          onChange={update('confirmPassword')}
          error={errors.confirmPassword}
        />
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-brand-600 px-4 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700 disabled:opacity-60"
        >
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
}

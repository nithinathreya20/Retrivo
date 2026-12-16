import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.js';

export default function LandingPage() {
  const { status } = useAuth();
  if (status === 'authenticated') return <Navigate to="/browse" replace />;

  return (
    <section>
      <div className="mx-auto max-w-2xl pt-4 text-center sm:pt-10">
        <img src="/logo.svg" alt="" className="mx-auto mb-6 h-24 w-auto sm:h-32" />
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Lost it? Found it?
        </h1>
        <p className="mt-4 text-base text-slate-600 sm:text-lg">
          Retrivo helps students return lost items on campus. Finders keep identifying details
          private, so only the real owner can prove an item is theirs.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            to="/register"
            className="rounded-lg bg-brand-600 px-5 py-2.5 font-medium text-white shadow-sm hover:bg-brand-700"
          >
            Create an account
          </Link>
          <Link
            to="/login"
            className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            Log in
          </Link>
        </div>
        {import.meta.env.DEV && <ApiStatusBadge />}
      </div>

      <h2 className="mt-16 text-center text-xl font-semibold tracking-tight text-slate-900">
        How it works
      </h2>
      <ol className="mx-auto mt-6 grid max-w-5xl gap-4 sm:grid-cols-3">
        {STEPS.map(({ title, text }, index) => (
          <li key={title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700"
            >
              {index + 1}
            </span>
            <h3 className="mt-3 font-semibold text-slate-900">{title}</h3>
            <p className="mt-1 text-sm text-slate-600">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const STEPS = [
  {
    title: 'Report it',
    text: 'Post what you lost or found. A finder adds private details that only they can see.',
  },
  {
    title: 'Claim it',
    text: 'The owner describes the item. The finder compares the claim with their private details.',
  },
  {
    title: 'Hand it over',
    text: 'Once a claim is approved, the owner gets the handover instructions and contact details.',
  },
];

const STATUS_TEXT = {
  checking: 'Checking API…',
  ok: 'API and database connected',
  'no-db': 'API reachable, database disconnected',
  down: 'API unreachable. Is the server running?',
};

function ApiStatusBadge() {
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    const controller = new AbortController();
    api
      .get('/health', { signal: controller.signal })
      .then((data) => setStatus(data.database === 'connected' ? 'ok' : 'no-db'))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        // The health check answers 503 DATABASE_UNAVAILABLE when the API is up but the DB isn't.
        setStatus(err.code === 'DATABASE_UNAVAILABLE' ? 'no-db' : 'down');
      });
    return () => controller.abort();
  }, []);

  return (
    <p className="mt-8 text-sm text-slate-500" role="status">
      Dev check: {STATUS_TEXT[status]}
    </p>
  );
}

import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.js';

export default function LandingPage() {
  const { status } = useAuth();
  if (status === 'authenticated') return <Navigate to="/browse" replace />;

  return (
    <section className="mx-auto max-w-2xl text-center">
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Lost it? Found it?</h1>
      <p className="mt-4 text-lg text-slate-600">
        Retrivo helps students return lost items on campus. Finders keep identifying details
        private, so only the real owner can prove an item is theirs.
      </p>
      <div className="mt-8 flex justify-center gap-3">
        <Link
          to="/register"
          className="rounded-md bg-indigo-600 px-5 py-2.5 font-medium text-white hover:bg-indigo-700"
        >
          Create an account
        </Link>
        <Link
          to="/login"
          className="rounded-md border border-slate-300 px-5 py-2.5 font-medium text-slate-700 hover:bg-slate-50"
        >
          Log in
        </Link>
      </div>
      {import.meta.env.DEV && <ApiStatusBadge />}
    </section>
  );
}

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

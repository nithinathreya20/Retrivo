import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export default function LandingPage() {
  const [apiStatus, setApiStatus] = useState('checking');

  useEffect(() => {
    const controller = new AbortController();
    api
      .get('/health', { signal: controller.signal })
      .then((data) => setApiStatus(data.database === 'connected' ? 'ok' : 'no-db'))
      .catch((err) => {
        if (err.name !== 'AbortError') setApiStatus('down');
      });
    return () => controller.abort();
  }, []);

  return (
    <section className="mx-auto max-w-2xl text-center">
      <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Lost it? Found it?</h1>
      <p className="mt-4 text-lg text-slate-600">
        Retrivo helps students return lost items on campus. Finders keep identifying details
        private, so only the real owner can prove an item is theirs.
      </p>
      {import.meta.env.DEV && <ApiStatusBadge status={apiStatus} />}
    </section>
  );
}

const STATUS_TEXT = {
  checking: 'Checking API…',
  ok: 'API and database connected',
  'no-db': 'API reachable, database disconnected',
  down: 'API unreachable. Is the server running?',
};

function ApiStatusBadge({ status }) {
  return (
    <p className="mt-8 text-sm text-slate-500" role="status">
      Dev check: {STATUS_TEXT[status]}
    </p>
  );
}

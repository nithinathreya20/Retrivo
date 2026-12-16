import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const STATUS_TEXT = {
  checking: 'Checking API…',
  ok: 'API and database connected',
  'no-db': 'API reachable, database disconnected',
  down: 'API unreachable. Is the server running?',
};

/** Dev-only line showing whether the API and database are reachable (GET /api/health). */
export default function ApiStatusBadge() {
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
    <p className="mt-4 text-center text-xs text-slate-500" role="status">
      Dev check: {STATUS_TEXT[status]}
    </p>
  );
}

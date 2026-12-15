import { useEffect, useState } from 'react';
import { api } from './api.js';

// Categories and location suggestions change only when the server restarts,
// so one request per page load is enough.
let cached = null;

export function resetReferenceCache() {
  cached = null;
}

/** GET /api/reference: { categories, locationSuggestions }. */
export function useReference() {
  const [state, setState] = useState({ data: null, error: null });

  useEffect(() => {
    let active = true;
    cached ??= api.get('/reference').catch((err) => {
      cached = null; // allow a retry on the next mount
      throw err;
    });
    cached.then(
      (data) => active && setState({ data, error: null }),
      (error) => active && setState({ data: null, error }),
    );
    return () => {
      active = false;
    };
  }, []);

  return state;
}

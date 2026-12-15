import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

/**
 * GET `path` and track loading/ready/error (FR-61). The result is stored with
 * the request key it answers, so "loading" is derived (key changed, no answer
 * yet) rather than set inside the effect. Pass path = null to skip the request.
 * Answers for an old key are aborted, and ignored if they arrive anyway.
 */
export function useApiQuery(path) {
  const [reloadCount, setReloadCount] = useState(0);
  const [state, setState] = useState({ key: null, data: null, error: null });
  const key = path ? `${path}#${reloadCount}` : null;

  useEffect(() => {
    if (!key) return undefined;
    const controller = new AbortController();
    // Aborting usually rejects the old request, but an answer that already
    // arrived can still settle afterwards. Storing it would make the current
    // request look unanswered, so anything after cleanup is dropped.
    let current = true;
    api.get(path, { signal: controller.signal }).then(
      (data) => {
        if (current) setState({ key, data, error: null });
      },
      (error) => {
        if (current && error.name !== 'AbortError') setState({ key, data: null, error });
      },
    );
    return () => {
      current = false;
      controller.abort();
    };
  }, [key, path]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  const settled = key !== null && state.key === key;
  let status = 'idle';
  if (key) status = !settled ? 'loading' : state.error ? 'error' : 'ready';

  return {
    status,
    data: settled ? state.data : null,
    error: settled ? state.error : null,
    reload,
  };
}

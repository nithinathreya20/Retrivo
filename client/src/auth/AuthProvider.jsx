import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, onSessionEnded } from '../lib/api.js';
import { AuthContext } from './AuthContext.js';
import ErrorState from '../components/ErrorState.jsx';

/** Answers to /auth/me that really mean "no session". */
const SIGNED_OUT_CODES = new Set(['UNAUTHORIZED', 'ACCOUNT_SUSPENDED']);

/**
 * Holds who is signed in. On startup it asks the server (GET /api/auth/me);
 * the browser sends the HTTP-only cookie automatically, so a page refresh keeps
 * the session without any token in JavaScript or localStorage (FR-04).
 */
export default function AuthProvider({ children }) {
  // endedBy: 'logout' when the user logged out on purpose (guards then go to '/login'
  // instead of /login), otherwise null.
  const [state, setState] = useState({ status: 'loading', user: null, endedBy: null });
  const [notice, setNotice] = useState(null);

  // Bumped by "Try again" to run the startup check again.
  const [attempt, setAttempt] = useState(0);

  // AU-7: only an answer that means "no session" signs the user out. If the
  // server can't be reached or fails (network error, 503, 500), the session
  // may well be fine, so say so and offer a retry instead of going to /login.
  useEffect(() => {
    const controller = new AbortController();
    api
      .get('/auth/me', { signal: controller.signal, quiet: true })
      .then(({ user }) => setState({ status: 'authenticated', user, endedBy: null }))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setState(
          SIGNED_OUT_CODES.has(err.code)
            ? { status: 'anonymous', user: null, endedBy: null }
            : { status: 'unavailable', user: null, endedBy: null, error: err },
        );
      });
    return () => controller.abort();
  }, [attempt]);

  const retryStartup = useCallback(() => {
    setState({ status: 'loading', user: null, endedBy: null });
    setAttempt((n) => n + 1);
  }, []);

  // Any API call that comes back UNAUTHORIZED or ACCOUNT_SUSPENDED ends the session (FR-65).
  useEffect(
    () =>
      onSessionEnded((err) => {
        setState({ status: 'anonymous', user: null, endedBy: null });
        setNotice(
          err.code === 'ACCOUNT_SUSPENDED'
            ? 'Your account has been suspended.'
            : 'Your session has ended. Please log in again.',
        );
      }),
    [],
  );

  const login = useCallback(async (credentials) => {
    const { user } = await api.post('/auth/login', credentials, { quiet: true });
    setNotice(null);
    setState({ status: 'authenticated', user, endedBy: null });
    return user;
  }, []);

  const register = useCallback(async (details) => {
    const { user } = await api.post('/auth/register', details, { quiet: true });
    setNotice(null);
    setState({ status: 'authenticated', user, endedBy: null });
    return user;
  }, []);

  // Only the server can delete the HTTP-only cookie. If the request fails, the
  // cookie survives, so pretending to be logged out would be unsafe on a shared
  // computer: a reload would sign the user straight back in (AU-2). The local
  // state is cleared only once the server confirms (204), or says there was no
  // session anyway (401); any other failure is rethrown for the caller to show.
  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { quiet: true });
    } catch (err) {
      if (err.status !== 401) throw err;
    }
    setState({ status: 'anonymous', user: null, endedBy: 'logout' });
  }, []);

  const clearNotice = useCallback(() => setNotice(null), []);

  const value = useMemo(
    () => ({ ...state, notice, login, register, logout, clearNotice }),
    [state, notice, login, register, logout, clearNotice],
  );
  if (state.status === 'unavailable') {
    return (
      <main className="mx-auto mt-16 max-w-md px-4">
        <h1 className="mb-6">
          <img src="/logo.svg" alt="Retrivo" className="mx-auto h-20 w-auto" />
        </h1>
        <ErrorState
          message={
            state.error?.code === 'NETWORK_ERROR'
              ? 'Could not reach the server. Check your connection and try again.'
              : 'Retrivo is temporarily unavailable. Please try again in a moment.'
          }
          onRetry={retryStartup}
        />
      </main>
    );
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

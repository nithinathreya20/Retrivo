/**
 * Thin fetch wrapper for the Retrivo API.
 * - Always sends the HTTP-only auth cookie (credentials: 'include'). The token
 *   itself is never visible to JavaScript and never stored in localStorage.
 * - Success bodies are { data }: this returns `data` (null for 204).
 * - Errors { error: { code, message, details } } become an ApiError, so
 *   callers can show field errors (FR-62).
 * - UNAUTHORIZED / ACCOUNT_SUSPENDED end the session through one listener
 *   (FR-65). Any other 403 does not log the user out (R-8).
 */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Per-field messages from a VALIDATION_ERROR or EMAIL_TAKEN response. */
  get fields() {
    return this.details?.fields ?? {};
  }
}

export const SESSION_ENDING_CODES = new Set(['UNAUTHORIZED', 'ACCOUNT_SUSPENDED']);

let sessionEndedListener = null;

/** Registers the single handler called when the server says the session is over. */
export function onSessionEnded(listener) {
  sessionEndedListener = listener;
  return () => {
    if (sessionEndedListener === listener) sessionEndedListener = null;
  };
}

export async function apiRequest(path, { method = 'GET', body, signal, quiet = false } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server. Check your connection.');
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    const error = payload?.error;
    const apiError = new ApiError(
      response.status,
      error?.code ?? 'UNKNOWN_ERROR',
      error?.message ?? `Request failed (${response.status})`,
      error?.details,
    );
    // `quiet` is for the auth calls themselves (e.g. /auth/me at startup), whose
    // 401 is an expected answer rather than a session that just ended.
    if (!quiet && SESSION_ENDING_CODES.has(apiError.code)) sessionEndedListener?.(apiError);
    throw apiError;
  }
  return payload?.data ?? null;
}

export const api = {
  get: (path, options) => apiRequest(path, { ...options, method: 'GET' }),
  post: (path, body, options) => apiRequest(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => apiRequest(path, { ...options, method: 'PATCH', body }),
};

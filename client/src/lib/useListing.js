import { useApiQuery } from './useApiQuery.js';

/**
 * GET /api/listings/:id. status: loading | ready | not-found | error. A 404
 * (missing, malformed id, or not visible to this user) shows the 404 page (FR-64).
 */
export function useListing(id) {
  const query = useApiQuery(`/listings/${encodeURIComponent(id)}`);
  const notFound = query.status === 'error' && query.error.status === 404;
  return {
    status: notFound ? 'not-found' : query.status,
    listing: query.data?.listing ?? null,
    isOwner: query.data?.viewer.isOwner ?? false,
    // The viewer's own claim on this listing ({ id, status }) or null (FR-27).
    myClaim: query.data?.viewer.myClaim ?? null,
    error: query.error,
    reload: query.reload,
  };
}

/**
 * Creator-only private details (GET /api/listings/:id/private). Requested only
 * once the server has said this user is the creator; the server checks again.
 */
export function usePrivateDetails(id, enabled) {
  const query = useApiQuery(enabled ? `/listings/${encodeURIComponent(id)}/private` : null);
  return { status: query.status, privateDetails: query.data?.privateDetails ?? null };
}

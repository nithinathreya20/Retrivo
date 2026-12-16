import { Link, Navigate, useSearchParams } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { formatDateTime, parsePage } from '../lib/listings.js';
import { ClaimStatusBadge, StatusBadge, TypeBadge } from '../components/Badges.jsx';
import HandoverDetails from '../components/HandoverDetails.jsx';
import Pagination from '../components/Pagination.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';

/**
 * My claims (FR-32, US-11). Each claim shows a minimal listing summary that
 * stays visible even if the listing is closed or removed (R-7), the decision,
 * and, for an approved claim on a Claimed or Recovered listing, the handover
 * details (FR-37). Never the listing's private details.
 */
export default function MyClaimsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get('page'));
  const result = useApiQuery(`/claims/mine${page ? `?page=${page}` : ''}`, { keepPrevious: true });

  if (result.status === 'ready' && result.data.page > result.data.totalPages && result.data.total) {
    const last = result.data.totalPages;
    return <Navigate replace to={{ search: last > 1 ? `?page=${last}` : '' }} />;
  }

  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">My claims</h1>
      <div
        className={`mt-6 transition-opacity ${result.refreshing ? 'opacity-60' : ''}`}
        aria-live="polite"
        aria-busy={result.refreshing}
      >
        {result.status === 'loading' && <Spinner label="Loading your claims…" />}
        {result.status === 'error' && (
          <ErrorState message={result.error.message} onRetry={result.reload} />
        )}
        {result.status === 'ready' && result.data.total === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="font-medium text-slate-900">You haven&apos;t claimed anything yet.</p>
            <p className="mt-2 text-sm text-slate-600">
              <Link to="/browse?type=FOUND" className="font-medium text-brand-600 hover:underline">
                Browse found items
              </Link>{' '}
              to look for something you lost.
            </p>
          </div>
        )}
        {result.status === 'ready' && result.data.total > 0 && (
          <>
            <ul className="space-y-4">
              {result.data.items.map((claim) => (
                <ClaimRow key={claim.id} claim={claim} />
              ))}
            </ul>
            <Pagination
              page={result.data.page}
              totalPages={result.data.totalPages}
              onPage={(next) => setSearchParams(next > 1 ? { page: String(next) } : {})}
            />
          </>
        )}
      </div>
    </section>
  );
}

function ClaimRow({ claim }) {
  const { listing } = claim;
  return (
    <li className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <ClaimStatusBadge status={claim.status} />
        {listing && <TypeBadge type={listing.type} />}
        {listing && <StatusBadge status={listing.status} />}
      </div>
      <h2 className="font-semibold text-slate-900">
        {listing?.viewable ? (
          <Link to={`/listings/${listing.id}`} className="hover:underline">
            {listing.title}
          </Link>
        ) : (
          (listing?.title ?? 'Listing unavailable')
        )}
      </h2>
      <p className="text-sm text-slate-500">Submitted {formatDateTime(claim.createdAt)}</p>
      {!listing?.viewable && (
        <p className="text-sm text-slate-600">This listing is no longer available to view.</p>
      )}
      {claim.status === 'REJECTED' && (
        <p className="text-sm text-slate-700">
          Rejected{claim.rejectionNote ? `: “${claim.rejectionNote}”` : '.'}
        </p>
      )}
      {claim.status === 'CANCELLED' && (
        <p className="text-sm text-slate-700">The finder closed the listing.</p>
      )}
      {claim.status === 'WITHDRAWN' && (
        <p className="text-sm text-slate-700">You withdrew this claim.</p>
      )}
      {claim.status === 'APPROVED' && !claim.handover && (
        <p className="text-sm text-slate-700">Approved. This listing is no longer active.</p>
      )}
      <HandoverDetails handover={claim.handover} />
    </li>
  );
}

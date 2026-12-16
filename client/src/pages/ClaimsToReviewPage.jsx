import { Link, Navigate, useSearchParams } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { formatDateTime, parsePage } from '../lib/listings.js';
import Pagination from '../components/Pagination.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';

/**
 * Claims to review (FR-38, US-10 AC9): pending claims across the user's FOUND
 * listings, newest first. Rows carry no claim text; the comparison happens on
 * the listing page, next to the private details.
 */
export default function ClaimsToReviewPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get('page'));
  const result = useApiQuery(`/claims/to-review${page ? `?page=${page}` : ''}`, {
    keepPrevious: true,
  });

  if (result.status === 'ready' && result.data.page > result.data.totalPages && result.data.total) {
    const last = result.data.totalPages;
    return <Navigate replace to={{ search: last > 1 ? `?page=${last}` : '' }} />;
  }

  return (
    <section>
      <h1 className="text-2xl font-semibold tracking-tight">Claims to review</h1>
      <p className="mt-1 text-sm text-slate-600">
        Open a listing to compare each claim with your private details.
      </p>
      <div
        className={`mt-6 transition-opacity ${result.refreshing ? 'opacity-60' : ''}`}
        aria-live="polite"
        aria-busy={result.refreshing}
      >
        {result.status === 'loading' && <Spinner label="Loading claims to review…" />}
        {result.status === 'error' && (
          <ErrorState message={result.error.message} onRetry={result.reload} />
        )}
        {result.status === 'ready' && result.data.total === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="font-medium text-slate-900">No claims are waiting for you.</p>
          </div>
        )}
        {result.status === 'ready' && result.data.total > 0 && (
          <>
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {result.data.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-medium text-slate-900">{item.listing.title}</p>
                    <p className="text-sm text-slate-500">
                      Claim submitted {formatDateTime(item.createdAt)}
                    </p>
                  </div>
                  <Link
                    to={`/listings/${item.listing.id}#claims`}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Review<span className="sr-only"> claim on {item.listing.title}</span>
                  </Link>
                </li>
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

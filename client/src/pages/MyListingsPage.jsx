import { Link, Navigate, useSearchParams } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { parsePage } from '../lib/listings.js';
import ListingCard from '../components/ListingCard.jsx';
import Pagination from '../components/Pagination.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';

/** My listings (FR-17): every status, newest first, with pending-claim counts on FOUND cards (R-6). */
export default function MyListingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get('page')); // invalid values ignored (IM-4)
  const result = useApiQuery(`/listings/mine${page ? `?page=${page}` : ''}`);

  // A bookmarked page that is now past the end goes to the last page (IM-3).
  if (result.status === 'ready' && result.data.page > result.data.totalPages && result.data.total) {
    const last = result.data.totalPages;
    return <Navigate replace to={{ search: last > 1 ? `?page=${last}` : '' }} />;
  }

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">My listings</h1>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/me/reviews"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Claims to review
          </Link>
          <Link
            to="/listings/new"
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Report an item
          </Link>
        </div>
      </div>

      <div className="mt-6" aria-live="polite">
        {result.status === 'loading' && <Spinner label="Loading your listings…" />}
        {result.status === 'error' && (
          <ErrorState message={result.error.message} onRetry={result.reload} />
        )}
        {result.status === 'ready' && result.data.total === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="font-medium text-slate-900">You haven&apos;t reported anything yet.</p>
            <p className="mt-2 text-sm text-slate-600">
              <Link
                to="/listings/new?type=LOST"
                className="font-medium text-indigo-600 hover:underline"
              >
                Report a lost item
              </Link>{' '}
              or{' '}
              <Link
                to="/listings/new?type=FOUND"
                className="font-medium text-indigo-600 hover:underline"
              >
                report a found item
              </Link>
              .
            </p>
          </div>
        )}
        {result.status === 'ready' && result.data.total > 0 && (
          <>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.data.items.map((listing) => (
                <ListingCard key={listing.id} listing={listing} />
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

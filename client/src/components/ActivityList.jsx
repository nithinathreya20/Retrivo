import { Link } from 'react-router';
import { useState } from 'react';
import { useApiQuery } from '../lib/useApiQuery.js';
import { describeActivity } from '../lib/activity.js';
import { formatDateTime } from '../lib/listings.js';
import Pagination from './Pagination.jsx';
import Spinner from './Spinner.jsx';
import ErrorState from './ErrorState.jsx';

/**
 * A paged list of activity entries from `path` (My activity, or a listing's
 * timeline), with loading, empty and error states. `linkListings` links each
 * entry to its listing (off on the listing's own page).
 */
export default function ActivityList({ path, emptyText, linkListings = true }) {
  const [page, setPage] = useState(1);
  const result = useApiQuery(`${path}?page=${page}`, { keepPrevious: true });

  if (result.status === 'loading') return <Spinner label="Loading activity…" />;
  if (result.status === 'error') {
    return <ErrorState message={result.error.message} onRetry={result.reload} />;
  }
  if (result.status !== 'ready') return null;
  if (result.data.total === 0) return <p className="text-sm text-slate-600">{emptyText}</p>;

  return (
    <>
      <ol
        aria-busy={result.refreshing}
        className={`divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white transition-opacity ${
          result.refreshing ? 'opacity-60' : ''
        }`}
      >
        {result.data.items.map((entry) => (
          <li key={entry.id} className="p-3 text-sm">
            {linkListings && entry.listing ? (
              <Link to={`/listings/${entry.listing.id}`} className="hover:underline">
                {describeActivity(entry)}
              </Link>
            ) : (
              describeActivity(entry)
            )}
            <time dateTime={entry.createdAt} className="block text-xs text-slate-500">
              {formatDateTime(entry.createdAt)}
            </time>
          </li>
        ))}
      </ol>
      <Pagination page={result.data.page} totalPages={result.data.totalPages} onPage={setPage} />
    </>
  );
}

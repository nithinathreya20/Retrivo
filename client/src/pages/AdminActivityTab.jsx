import { Link, Navigate, useSearchParams } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { formatDateTime, parsePage } from '../lib/listings.js';
import { ACTION_LABEL, CAUSE_LABEL } from '../lib/admin.js';
import Pagination from '../components/Pagination.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';

/** The platform activity log (FR-52, US-16), newest first. Entries never hold private text (FR-42). */
export default function AdminActivityTab() {
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePage(searchParams.get('page'));
  const result = useApiQuery(`/admin/activity${page ? `?page=${page}` : ''}`, {
    keepPrevious: true,
  });

  if (result.status === 'ready' && result.data.page > result.data.totalPages && result.data.total) {
    const last = result.data.totalPages;
    return <Navigate replace to={{ search: last > 1 ? `?page=${last}` : '' }} />;
  }

  return (
    <div
      className={`transition-opacity ${result.refreshing ? 'opacity-60' : ''}`}
      aria-live="polite"
      aria-busy={result.refreshing}
    >
      {result.status === 'loading' && <Spinner label="Loading activity…" />}
      {result.status === 'error' && (
        <ErrorState message={result.error.message} onRetry={result.reload} />
      )}
      {result.status === 'ready' && result.data.total === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="font-medium text-slate-900">No activity yet.</p>
        </div>
      )}
      {result.status === 'ready' && result.data.total > 0 && (
        <>
          <ol className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {result.data.items.map((entry) => (
              <li key={entry.id} className="p-4 text-sm">
                <p>
                  <span className="font-medium">{entry.actor?.name ?? 'Unknown user'}</span>
                  {entry.actor?.role === 'ADMIN' && (
                    <span className="text-slate-500"> (admin)</span>
                  )}{' '}
                  {ACTION_LABEL[entry.action] ?? entry.action}{' '}
                  {entry.listingId && (
                    <Link
                      to={`/admin/listings/${entry.listingId}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {entry.listingTitle ?? 'a listing'}
                    </Link>
                  )}
                  {entry.targetUser && <span className="font-medium">{entry.targetUser.name}</span>}
                </p>
                <p className="mt-0.5 text-slate-500">
                  <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
                  {entry.cause && ` · because ${CAUSE_LABEL[entry.cause] ?? entry.cause}`}
                  {entry.changedFields?.length > 0 &&
                    ` · changed ${entry.changedFields.join(', ')}`}
                </p>
              </li>
            ))}
          </ol>
          <Pagination
            page={result.data.page}
            totalPages={result.data.totalPages}
            onPage={(next) => setSearchParams(next > 1 ? { page: String(next) } : {})}
          />
        </>
      )}
    </div>
  );
}

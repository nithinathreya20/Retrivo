import { useCallback } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { useReference } from '../lib/useReference.js';
import { useDebouncedParam, withParam } from '../lib/useDebouncedParam.js';
import { useSearchParamsUpdater } from '../lib/useSearchParamsUpdater.js';
import { STATUS_LABEL, formatCalendarDate, parsePage } from '../lib/listings.js';
import { ADMIN_STATUSES } from '../lib/admin.js';
import { StatusBadge, TypeBadge } from '../components/Badges.jsx';
import Pagination from '../components/Pagination.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';

const FILTER_KEYS = ['q', 'type', 'category', 'status', 'sort', 'page'];

/**
 * Every listing in every status (FR-50), with Browse's filter pattern: the
 * filters live in the URL, the keyword is debounced, and every change goes
 * back to page 1. No status filter means every status.
 */
export default function AdminListingsTab() {
  const [searchParams] = useSearchParams();
  const updateParams = useSearchParamsUpdater();
  const { data: reference } = useReference();
  const [keyword, setKeyword] = useDebouncedParam('q', updateParams);

  const valueOf = (key) =>
    key === 'page' ? parsePage(searchParams.get(key)) : searchParams.get(key);
  const queryString = new URLSearchParams(
    FILTER_KEYS.flatMap((key) => (valueOf(key) ? [[key, valueOf(key)]] : [])),
  ).toString();
  const result = useApiQuery(`/admin/listings${queryString ? `?${queryString}` : ''}`, {
    keepPrevious: true,
  });

  const setFilter = useCallback(
    (key, value) => {
      updateParams((params) => {
        if (key !== 'page') return withParam(params, key, value);
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      });
    },
    [updateParams],
  );

  if (result.status === 'ready' && result.data.page > result.data.totalPages && result.data.total) {
    const next = new URLSearchParams(searchParams);
    if (result.data.totalPages > 1) next.set('page', String(result.data.totalPages));
    else next.delete('page');
    return <Navigate replace to={{ search: next.toString() ? `?${next}` : '' }} />;
  }

  const hasFilters =
    Boolean(keyword.trim()) || FILTER_KEYS.some((key) => key !== 'page' && searchParams.get(key));
  function clearFilters() {
    setKeyword(''); // also drops a keyword still waiting for the debounce (SD-4)
    updateParams(() => new URLSearchParams());
  }
  function handleSearch(event) {
    event.preventDefault();
    updateParams((params) => withParam(params, 'q', keyword.trim()));
  }

  const select =
    'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500';

  return (
    <>
      <form
        onSubmit={handleSearch}
        role="search"
        aria-label="Filter listings"
        className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-4 lg:grid-cols-6"
      >
        <label className="col-span-2 text-sm font-medium text-slate-700">
          Keyword
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            maxLength={100}
            placeholder="Title, description or location"
            className={select}
          />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Type
          <select
            value={searchParams.get('type') ?? ''}
            onChange={(e) => setFilter('type', e.target.value)}
            className={select}
          >
            <option value="">Lost and found</option>
            <option value="LOST">Lost</option>
            <option value="FOUND">Found</option>
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Category
          <select
            value={searchParams.get('category') ?? ''}
            onChange={(e) => setFilter('category', e.target.value)}
            className={select}
          >
            <option value="">All categories</option>
            {(reference?.categories ?? []).map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Status
          <select
            value={searchParams.get('status') ?? ''}
            onChange={(e) => setFilter('status', e.target.value)}
            className={select}
          >
            <option value="">Any status</option>
            {ADMIN_STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABEL[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-700">
          Sort
          <select
            value={searchParams.get('sort') ?? 'newest'}
            onChange={(e) => setFilter('sort', e.target.value === 'newest' ? '' : e.target.value)}
            className={select}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
        <div className="col-span-2 flex flex-wrap items-end gap-2 lg:col-span-6">
          <button
            type="submit"
            className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            Search
          </button>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear filters
            </button>
          )}
        </div>
      </form>

      {/* Kept at least this tall so the page can't shrink under the search box and scroll it away. */}
      <div
        className={`mt-6 min-h-[80vh] transition-opacity ${result.refreshing ? 'opacity-60' : ''}`}
        aria-live="polite"
        aria-busy={result.refreshing}
      >
        {result.status === 'loading' && <Spinner label="Loading listings…" />}
        {result.status === 'error' && (
          <ErrorState
            message={Object.values(result.error.fields ?? {})[0] ?? result.error.message}
            onRetry={result.reload}
          />
        )}
        {result.status === 'ready' && result.data.total === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="font-medium text-slate-900">No listings match.</p>
          </div>
        )}
        {result.status === 'ready' && result.data.total > 0 && (
          <>
            <p className="mb-3 text-sm text-slate-600">
              {result.data.total} {result.data.total === 1 ? 'listing' : 'listings'}
            </p>
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {result.data.items.map((listing) => (
                <li
                  key={listing.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-4"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/admin/listings/${listing.id}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {listing.title}
                    </Link>
                    <p className="text-sm text-slate-600">
                      {listing.category} · {listing.location} ·{' '}
                      {formatCalendarDate(listing.eventDate)}
                      {listing.pendingClaimCount > 0 &&
                        ` · ${listing.pendingClaimCount} pending ${
                          listing.pendingClaimCount === 1 ? 'claim' : 'claims'
                        }`}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <TypeBadge type={listing.type} />
                    <StatusBadge status={listing.status} />
                  </div>
                </li>
              ))}
            </ul>
            <Pagination
              page={result.data.page}
              totalPages={result.data.totalPages}
              onPage={(page) => setFilter('page', page > 1 ? String(page) : '')}
            />
          </>
        )}
      </div>
    </>
  );
}

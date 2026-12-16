import { useCallback, useId, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { useAuth } from '../auth/AuthContext.js';
import { useReference } from '../lib/useReference.js';
import { useDebouncedParam, withParam } from '../lib/useDebouncedParam.js';
import { useSearchParamsUpdater } from '../lib/useSearchParamsUpdater.js';
import { BROWSE_STATUSES, STATUS_LABEL, parsePage } from '../lib/listings.js';
import ListingCard from '../components/ListingCard.jsx';
import Pagination from '../components/Pagination.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';

const FILTER_KEYS = ['q', 'type', 'category', 'status', 'location', 'from', 'to', 'sort', 'page'];

/**
 * Browse and search (FR-20 to FR-25). The filters live in the URL query
 * string, so results can be bookmarked and Back works. The server does all
 * filtering and paging.
 *
 * Requests: one per URL change. Keyword and location are debounced
 * (useDebouncedParam), so typing a word is one request; selects and dates
 * apply at once. useApiQuery aborts and ignores the answer to an outdated
 * URL, so a slow old search can never replace newer results.
 */
export default function BrowsePage() {
  const { user } = useAuth();
  // Below lg the filters after the keyword fold away so results start sooner.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const [searchParams] = useSearchParams();
  // Every filter writes through this one updater, so changes never overwrite each other.
  const updateParams = useSearchParamsUpdater();
  const { data: reference } = useReference();
  const [keyword, setKeyword] = useDebouncedParam('q', updateParams);
  const [location, setLocation] = useDebouncedParam('location', updateParams);
  const from = searchParams.get('from') ?? '';
  const to = searchParams.get('to') ?? '';
  // Caught here rather than sent: the server would only answer 400 (FR-24).
  const dateRangeError =
    from && to && from > to ? 'The "to" date must be on or after the "from" date.' : null;
  // An invalid page (e.g. ?page=abc) is dropped rather than sent (IM-4).
  const valueOf = (key) =>
    key === 'page' ? parsePage(searchParams.get(key)) : searchParams.get(key);
  const queryString = new URLSearchParams(
    FILTER_KEYS.flatMap((key) => (valueOf(key) ? [[key, valueOf(key)]] : [])),
  ).toString();
  const result = useApiQuery(
    dateRangeError ? null : `/listings${queryString ? `?${queryString}` : ''}`,
    { keepPrevious: true },
  );

  const setFilter = useCallback(
    (key, value) => {
      updateParams((params) => {
        if (key !== 'page') return withParam(params, key, value); // new filters start at page 1
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      });
    },
    [updateParams],
  );

  // Enter (or the Search button) applies the typed text at once, without
  // waiting for the debounce. One URL update for both fields.
  function handleSearch(event) {
    event.preventDefault();
    updateParams((params) =>
      withParam(withParam(params, 'q', keyword.trim()), 'location', location.trim()),
    );
  }

  // A bookmarked page that is now past the end goes to the last page (IM-3).
  if (result.status === 'ready' && result.data.page > result.data.totalPages && result.data.total) {
    const next = new URLSearchParams(searchParams);
    if (result.data.totalPages > 1) next.set('page', String(result.data.totalPages));
    else next.delete('page');
    return <Navigate replace to={{ search: next.toString() ? `?${next}` : '' }} />;
  }

  // Text still waiting for the debounce counts too, so Clear filters is offered
  // as soon as something is typed.
  const hasFilters =
    Boolean(keyword.trim() || location.trim()) ||
    FILTER_KEYS.some((key) => key !== 'page' && searchParams.get(key));

  // SD-4: empty the text inputs as well as the URL. Otherwise a keyword typed
  // less than SEARCH_DEBOUNCE_MS ago is still waiting, and would be written
  // back to the URL right after the clear.
  function clearFilters() {
    setKeyword('');
    setLocation('');
    updateParams(() => new URLSearchParams());
  }
  // Filters other than the keyword, counted on the phone-size "Filters" button.
  const activeFilters =
    (location.trim() ? 1 : 0) +
    ['type', 'category', 'status', 'sort', 'from', 'to'].filter((key) => searchParams.get(key))
      .length;
  const select =
    'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500';

  return (
    <section>
      {/* "Report item" lives in the header, so it isn't repeated here. */}
      <h1 className="text-2xl font-semibold tracking-tight">Browse listings</h1>
      <p className="mt-1 text-sm text-slate-600">
        Reporters stay anonymous. Private identifying details are never shown here.
      </p>

      <form
        onSubmit={handleSearch}
        role="search"
        // Two short filters per row on phones; one row of six from lg up.
        className="mt-6 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:grid-cols-6"
      >
        <div className="col-span-2 flex items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-medium text-slate-700">
            Keyword
            <input
              name="q"
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              maxLength={100}
              placeholder="e.g. bottle"
              className={select}
            />
          </label>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls={filtersId}
            aria-label={activeFilters ? `Filters, ${activeFilters} active` : undefined}
            onClick={() => setFiltersOpen((open) => !open)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 lg:hidden"
          >
            Filters
            {activeFilters > 0 && (
              <span
                aria-hidden="true"
                className="rounded-full bg-brand-600 px-1.5 text-xs font-semibold text-white"
              >
                {activeFilters}
              </span>
            )}
          </button>
        </div>
        {/* display: contents keeps these in the form's grid; below lg they hide until "Filters" is pressed. */}
        <div id={filtersId} className={`${filtersOpen ? 'contents' : 'hidden'} lg:contents`}>
          <label className="col-span-2 text-sm font-medium text-slate-700">
            Location
            <input
              name="location"
              type="search"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              maxLength={120}
              placeholder="e.g. library"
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
              value={searchParams.get('status') ?? 'OPEN'}
              onChange={(e) => setFilter('status', e.target.value === 'OPEN' ? '' : e.target.value)}
              className={select}
            >
              {BROWSE_STATUSES.map((status) => (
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
          <label className="text-sm font-medium text-slate-700">
            Lost or found from
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFilter('from', e.target.value)}
              aria-invalid={dateRangeError ? true : undefined}
              className={select}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Lost or found to
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setFilter('to', e.target.value)}
              aria-invalid={dateRangeError ? true : undefined}
              className={select}
            />
          </label>
        </div>
        {dateRangeError && (
          <p role="alert" className="text-sm text-red-700 col-span-2 lg:col-span-6">
            {dateRangeError}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-2 col-span-2 lg:col-span-6">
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
          {/* <span className="text-xs text-slate-500">
            Results update as you type. Private identifying details are never searched.
          </span> */}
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
            // A bad bookmarked value (e.g. ?type=x) gets the server's own
            // message for that field, not just "correct the highlighted fields".
            message={Object.values(result.error.fields ?? {})[0] ?? result.error.message}
            onRetry={result.reload}
          />
        )}
        {result.status === 'ready' && result.data.total === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="font-medium text-slate-900">Nothing matches.</p>
            {user.role === 'USER' && (
              <p className="mt-1 text-sm text-slate-600">
                Lost something?{' '}
                <Link
                  to="/listings/new?type=LOST"
                  className="font-medium text-brand-600 hover:underline"
                >
                  Report your lost item
                </Link>
                .
              </p>
            )}
          </div>
        )}
        {result.status === 'ready' && result.data.total > 0 && (
          <>
            <p className="mb-3 text-sm text-slate-600">
              {result.data.total} {result.data.total === 1 ? 'listing' : 'listings'}
            </p>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.data.items.map((listing) => (
                <ListingCard key={listing.id} listing={listing} />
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
    </section>
  );
}

import { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { useDebouncedParam, withParam } from '../lib/useDebouncedParam.js';
import { useSearchParamsUpdater } from '../lib/useSearchParamsUpdater.js';
import { formatDateTime, parsePage } from '../lib/listings.js';
import {
  REMOVAL_REASON_MAX,
  reinstateUser,
  suspendUser,
  validateRemovalReason,
} from '../lib/admin.js';
import { UserStatusBadge } from '../components/Badges.jsx';
import ConfirmPanel from '../components/ConfirmPanel.jsx';
import TextField from '../components/TextField.jsx';
import Pagination from '../components/Pagination.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';

/**
 * Users (FR-56, FR-57): search by name or email, suspend with a required
 * reason, reinstate. Admin rows have no actions (the server refuses them too,
 * R-9). Suspension hides the user's Open listings from Browse and ends their
 * session; their listings and claims keep their statuses.
 */
export default function AdminUsersTab() {
  const [searchParams] = useSearchParams();
  const updateParams = useSearchParamsUpdater();
  const [keyword, setKeyword] = useDebouncedParam('q', updateParams);
  const q = searchParams.get('q');
  const page = parsePage(searchParams.get('page'));
  const query = new URLSearchParams({ ...(q && { q }), ...(page && { page: String(page) }) });
  const result = useApiQuery(`/admin/users${query.size ? `?${query}` : ''}`, {
    keepPrevious: true,
  });

  // The row whose confirmation is open: { id, name, action: 'suspend' | 'reinstate' }.
  const [pending, setPending] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(null);
  const [notice, setNotice] = useState(null);

  if (result.status === 'ready' && result.data.page > result.data.totalPages && result.data.total) {
    const next = new URLSearchParams(searchParams);
    if (result.data.totalPages > 1) next.set('page', String(result.data.totalPages));
    else next.delete('page');
    return <Navigate replace to={{ search: next.toString() ? `?${next}` : '' }} />;
  }

  function open(user, action) {
    setNotice(null);
    setReason('');
    setReasonError(null);
    setPending({ id: user.id, name: user.name, action });
  }

  async function confirm() {
    if (pending.action === 'suspend') {
      const problem = validateRemovalReason(reason, 'Give a reason for suspending this account');
      setReasonError(problem);
      if (problem) return false;
      try {
        await suspendUser(pending.id, reason);
      } catch (err) {
        if (err.fields?.reason) {
          setReasonError(err.fields.reason);
          return false;
        }
        throw err; // ConfirmPanel shows it (e.g. 409 already suspended)
      }
      setNotice(`${pending.name} is suspended. Their open listings are hidden from Browse.`);
    } else {
      await reinstateUser(pending.id);
      setNotice(`${pending.name} is reinstated.`);
    }
    setPending(null);
    result.reload();
    return true;
  }

  const input =
    'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-500';

  return (
    <>
      <form
        role="search"
        aria-label="Search users"
        onSubmit={(event) => {
          event.preventDefault();
          updateParams((params) => withParam(params, 'q', keyword.trim()));
        }}
        className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4"
      >
        <label className="min-w-0 flex-1 text-sm font-medium text-slate-700">
          Name or email
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            maxLength={100}
            className={input}
          />
        </label>
        <button
          type="submit"
          className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          Search
        </button>
      </form>

      {/* Kept at least this tall so the page can't shrink under the search box and scroll it away. */}
      <div
        className={`mt-6 min-h-[80vh] transition-opacity ${result.refreshing ? 'opacity-60' : ''}`}
        aria-live="polite"
        aria-busy={result.refreshing}
      >
        {notice && (
          <p role="status" className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">
            {notice}
          </p>
        )}
        {result.status === 'loading' && <Spinner label="Loading users…" />}
        {result.status === 'error' && (
          <ErrorState
            message={Object.values(result.error.fields ?? {})[0] ?? result.error.message}
            onRetry={result.reload}
          />
        )}
        {result.status === 'ready' && result.data.total === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="font-medium text-slate-900">No users match.</p>
          </div>
        )}
        {result.status === 'ready' && result.data.total > 0 && (
          <>
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
              {result.data.items.map((user) => (
                <li key={user.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {user.name}
                        {user.role === 'ADMIN' && (
                          <span className="font-normal text-slate-500"> (admin)</span>
                        )}
                      </p>
                      <p className="text-sm text-slate-600">
                        {user.email} · joined {formatDateTime(user.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <UserStatusBadge status={user.status} />
                      {user.role === 'USER' && pending?.id !== user.id && (
                        <button
                          type="button"
                          onClick={() =>
                            open(user, user.status === 'SUSPENDED' ? 'reinstate' : 'suspend')
                          }
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {user.status === 'SUSPENDED' ? 'Reinstate' : 'Suspend'}
                        </button>
                      )}
                    </div>
                  </div>
                  {pending?.id === user.id && (
                    <div className="mt-3">
                      <ConfirmPanel
                        title={
                          pending.action === 'suspend'
                            ? `Suspend ${user.name}?`
                            : `Reinstate ${user.name}?`
                        }
                        confirmLabel={
                          pending.action === 'suspend' ? 'Suspend account' : 'Reinstate'
                        }
                        busyLabel={pending.action === 'suspend' ? 'Suspending…' : 'Reinstating…'}
                        tone={pending.action === 'suspend' ? 'red' : 'brand'}
                        onConfirm={confirm}
                        onCancel={() => setPending(null)}
                      >
                        {pending.action === 'suspend' ? (
                          <>
                            <p className="text-sm text-slate-600">
                              They are signed out and can&apos;t log in. Their open listings are
                              hidden from Browse and their pending claims can&apos;t be approved.
                              Nothing is deleted, and you can reinstate them later.
                            </p>
                            <TextField
                              as="textarea"
                              rows={2}
                              label="Reason (required)"
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              error={reasonError}
                              maxLength={REMOVAL_REASON_MAX}
                            />
                          </>
                        ) : (
                          <p className="text-sm text-slate-600">
                            They can log in again and their open listings return to Browse.
                          </p>
                        )}
                      </ConfirmPanel>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <Pagination
              page={result.data.page}
              totalPages={result.data.totalPages}
              onPage={(next) =>
                updateParams((params) => {
                  const updated = new URLSearchParams(params);
                  if (next > 1) updated.set('page', String(next));
                  else updated.delete('page');
                  return updated;
                })
              }
            />
          </>
        )}
      </div>
    </>
  );
}

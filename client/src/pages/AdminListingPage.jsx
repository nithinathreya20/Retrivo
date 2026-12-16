import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useApiQuery } from '../lib/useApiQuery.js';
import { formatCalendarDate, formatDateTime } from '../lib/listings.js';
import { REMOVAL_REASON_MAX, removeListing, validateRemovalReason } from '../lib/admin.js';
import { ClaimStatusBadge, StatusBadge, TypeBadge } from '../components/Badges.jsx';
import ConfirmPanel from '../components/ConfirmPanel.jsx';
import TextField from '../components/TextField.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';
import NotFoundPage from './NotFoundPage.jsx';

function Person({ person }) {
  if (!person) return <span className="text-slate-500">Unknown user</span>;
  return (
    <span>
      {person.name}{' '}
      <a href={`mailto:${person.email}`} className="text-indigo-700 hover:underline">
        {person.email}
      </a>
    </span>
  );
}

/**
 * Admin listing detail (FR-55): public fields and status, the creator's name
 * and email, and each claim's status, times and claimant. The server never
 * sends private details, claim text, handover instructions or notes (A9).
 * Remove (FR-51) asks for a required reason in a confirmation step.
 */
export default function AdminListingPage() {
  const { id } = useParams();
  const result = useApiQuery(`/admin/listings/${id}`);
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(null);
  const [notice, setNotice] = useState(null);

  if (result.status === 'error' && result.error.status === 404) return <NotFoundPage />;

  async function confirmRemove() {
    const problem = validateRemovalReason(reason);
    setReasonError(problem);
    if (problem) return false; // stay open with the field error
    try {
      await removeListing(id, reason);
    } catch (err) {
      if (err.fields?.reason) {
        setReasonError(err.fields.reason);
        return false;
      }
      throw err; // ConfirmPanel shows the message (e.g. 409 already removed)
    }
    setRemoving(false);
    setReason('');
    setNotice('Listing removed. Its pending claims were cancelled.');
    result.reload();
    return true;
  }

  return (
    <section>
      <Link to="/admin" className="text-sm text-indigo-700 hover:underline">
        ← All listings
      </Link>

      <div className="mt-3" aria-live="polite">
        {notice && (
          <p role="status" className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">
            {notice}
          </p>
        )}
        {result.status === 'loading' && <Spinner label="Loading listing…" />}
        {result.status === 'error' && (
          <ErrorState message={result.error.message} onRetry={result.reload} />
        )}
      </div>

      {result.status === 'ready' && (
        <AdminListingDetail
          {...result.data}
          removePanel={
            result.data.listing.status !== 'REMOVED' &&
            (removing ? (
              <ConfirmPanel
                title="Remove this listing?"
                confirmLabel="Remove listing"
                busyLabel="Removing…"
                tone="red"
                onConfirm={confirmRemove}
                onCancel={() => {
                  setRemoving(false);
                  setReasonError(null);
                }}
              >
                <p className="text-sm text-slate-600">
                  It disappears from Browse. Its creator still sees it, marked as removed, with your
                  reason.
                  {result.data.listing.pendingClaimCount > 0 &&
                    ` Its ${result.data.listing.pendingClaimCount} pending ${
                      result.data.listing.pendingClaimCount === 1 ? 'claim' : 'claims'
                    } will be cancelled.`}{' '}
                  This can&apos;t be undone.
                </p>
                <TextField
                  as="textarea"
                  rows={2}
                  label="Reason (required, shown to the creator)"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  error={reasonError}
                  maxLength={REMOVAL_REASON_MAX}
                  placeholder="e.g. Spam, or not a lost or found item"
                />
              </ConfirmPanel>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setRemoving(true);
                }}
                className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
              >
                Remove listing
              </button>
            ))
          }
        />
      )}
    </section>
  );
}

function AdminListingDetail({ listing, claims, removePanel }) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{listing.title}</h1>
        <div className="flex gap-2">
          <TypeBadge type={listing.type} />
          <StatusBadge status={listing.status} />
        </div>
      </div>

      <dl className="mt-4 grid gap-x-6 gap-y-3 rounded-lg border border-slate-200 bg-white p-4 text-sm sm:grid-cols-2">
        <div className="sm:col-span-2">
          <dt className="font-medium text-slate-500">Description</dt>
          <dd className="mt-0.5 whitespace-pre-line">{listing.description}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Category</dt>
          <dd>{listing.category}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Location</dt>
          <dd>{listing.location}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">
            {listing.type === 'FOUND' ? 'Date found' : 'Date lost'}
          </dt>
          <dd>{formatCalendarDate(listing.eventDate)}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Reported</dt>
          <dd>{formatDateTime(listing.createdAt)}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="font-medium text-slate-500">Created by</dt>
          <dd>
            <Person person={listing.creator} />
          </dd>
        </div>
        {listing.closedReason && (
          <div className="sm:col-span-2">
            <dt className="font-medium text-slate-500">Closed by the creator</dt>
            <dd>
              {listing.closedReason} ({formatDateTime(listing.closedAt)})
            </dd>
          </div>
        )}
        {listing.status === 'REMOVED' && (
          <div className="sm:col-span-2">
            <dt className="font-medium text-slate-500">Removed by a moderator</dt>
            <dd>
              {listing.removedReason}
              {listing.removedAt && ` (${formatDateTime(listing.removedAt)})`}
            </dd>
          </div>
        )}
      </dl>

      {removePanel && <div className="mt-4">{removePanel}</div>}

      <h2 className="mt-8 text-lg font-semibold">Claims</h2>
      {claims.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">No claims on this listing.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {claims.map((claim) => (
            <li key={claim.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div className="text-sm">
                <Person person={claim.claimant} />
                <p className="text-slate-500">
                  Submitted {formatDateTime(claim.createdAt)}
                  {claim.decidedAt && ` · decided ${formatDateTime(claim.decidedAt)}`}
                </p>
              </div>
              <ClaimStatusBadge status={claim.status} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-slate-500">
        Claim text, private details and handover instructions stay between the finder and the
        claimant and are not available to moderators.
      </p>
    </>
  );
}

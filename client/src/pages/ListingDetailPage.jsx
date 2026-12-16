import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.js';
import { useListing, usePrivateDetails } from '../lib/useListing.js';
import { formatCalendarDate, formatDateTime } from '../lib/listings.js';
import { StatusBadge, TypeBadge } from '../components/Badges.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorState from '../components/ErrorState.jsx';
import Alert from '../components/Alert.jsx';
import TextField from '../components/TextField.jsx';
import ClaimForm from '../components/ClaimForm.jsx';
import ClaimReview from '../components/ClaimReview.jsx';
import ActivityList from '../components/ActivityList.jsx';
import MyClaimPanel from '../components/MyClaimPanel.jsx';
import NotFoundPage from './NotFoundPage.jsx';
import { useFocusOnMount } from '../lib/useFocusOnMount.js';

/**
 * Listing detail (FR-26, FR-27). Everyone sees the public fields and never the
 * reporter (A4). The creator also gets the owner panel: private details,
 * fetched from the creator-only endpoint, the claims next to them, and the
 * edit/close/recover actions. Other users get the claim form or their own claim.
 */
export default function ListingDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { status, listing, isOwner, myClaim, error, reload } = useListing(id);

  if (status === 'loading') return <Spinner label="Loading listing…" />;
  if (status === 'not-found') return <NotFoundPage />;
  if (status === 'error') return <ErrorState message={error.message} onRetry={reload} />;

  return (
    <article className="mx-auto max-w-3xl">
      <Link
        to={isOwner ? '/me/listings' : '/browse'}
        className="text-sm text-indigo-600 hover:underline"
      >
        ← {isOwner ? 'My listings' : 'Browse'}
      </Link>

      <header className="mt-3">
        <div className="flex flex-wrap items-center gap-2">
          <TypeBadge type={listing.type} />
          <StatusBadge status={listing.status} />
        </div>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">{listing.title}</h1>
        <p className="mt-1 text-sm text-slate-500">
          Reported {formatDateTime(listing.createdAt)} by {isOwner ? 'you' : 'a Retrivo user'}
        </p>
      </header>

      <section className="mt-6 rounded-lg border border-slate-200 bg-white p-5">
        <p className="whitespace-pre-line text-slate-800">{listing.description}</p>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-slate-500">Category</dt>
            <dd className="font-medium">{listing.category}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Location</dt>
            <dd className="font-medium">{listing.location}</dd>
          </div>
          <div>
            <dt className="text-slate-500">
              {listing.type === 'FOUND' ? 'Date found' : 'Date lost'}
            </dt>
            <dd className="font-medium">{formatCalendarDate(listing.eventDate)}</dd>
          </div>
        </dl>
      </section>

      {isOwner ? (
        <OwnerPanel listing={listing} onChanged={reload} />
      ) : (
        <>
          <VisitorNote listing={listing} canReport={user.role === 'USER'} />
          {user.role === 'USER' && listing.type === 'FOUND' && (
            <ClaimSection listing={listing} myClaim={myClaim} onChanged={reload} />
          )}
        </>
      )}
    </article>
  );
}

function VisitorNote({ listing, canReport }) {
  if (listing.type === 'LOST' && listing.status === 'OPEN') {
    return (
      <p className="mt-6 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
        This is a lost-item notice, so it can&apos;t be claimed.
        {canReport && (
          <>
            {' '}
            Found it?{' '}
            <Link
              to="/listings/new?type=FOUND"
              className="font-medium text-indigo-600 hover:underline"
            >
              Report it as a found item
            </Link>{' '}
            and the owner can claim it from there.
          </>
        )}
      </p>
    );
  }
  return null;
}

/**
 * FR-27 for a FOUND listing someone else created: the viewer's own claim if
 * they have one, otherwise the claim button while the listing is Open.
 * Admins never see this (R-2).
 */
function ClaimSection({ listing, myClaim, onChanged }) {
  const [claiming, setClaiming] = useState(false);

  if (myClaim) return <MyClaimPanel claimId={myClaim.id} onChanged={onChanged} />;
  if (listing.status !== 'OPEN') {
    return (
      <p className="mt-6 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
        This item is no longer accepting claims.
      </p>
    );
  }
  if (claiming) {
    return (
      <div className="mt-6">
        <ClaimForm listing={listing} onSubmitted={onChanged} onCancel={() => setClaiming(false)} />
      </div>
    );
  }
  return (
    <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-700">
        Is this yours? Describe something only the owner would know, and the finder will compare it
        with their private notes.
      </p>
      <button
        type="button"
        onClick={() => setClaiming(true)}
        className="mt-3 rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
      >
        This is mine. Claim it
      </button>
    </div>
  );
}

function OwnerPanel({ listing, onChanged }) {
  const isFound = listing.type === 'FOUND';
  const priv = usePrivateDetails(listing.id, isFound);
  const [action, setAction] = useState(null); // 'close' | 'recover' | null

  // R-4: no edits once any claim exists, so private details can't be changed to match one.
  const editLocked = listing.status === 'OPEN' && listing.claimCount > 0;
  const canEdit = listing.status === 'OPEN' && !editLocked;
  const canClose = listing.status === 'OPEN' || listing.status === 'CLAIMED';
  const canRecover =
    (listing.type === 'LOST' && listing.status === 'OPEN') ||
    (isFound && listing.status === 'CLAIMED');

  return (
    <section aria-labelledby="owner-panel" className="mt-6 space-y-4">
      <h2 id="owner-panel" className="text-lg font-semibold">
        Your listing
      </h2>

      {listing.status === 'REMOVED' && (
        <Alert>
          Removed by a moderator{listing.removedReason ? `: ${listing.removedReason}` : '.'}
        </Alert>
      )}
      {listing.status === 'CLOSED' && (
        <Alert tone="info">
          You closed this listing{listing.closedReason ? `: ${listing.closedReason}` : '.'}
        </Alert>
      )}

      {isFound && (
        <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-4">
          <h3 className="text-sm font-semibold text-amber-900">
            <span aria-hidden="true">🔒 </span>Private details (only you can see this)
          </h3>
          {priv.status === 'loading' && <p className="mt-2 text-sm text-amber-900">Loading…</p>}
          {priv.status === 'error' && (
            <p className="mt-2 text-sm text-red-700">Could not load private details.</p>
          )}
          {priv.status === 'ready' && (
            <p className="mt-2 whitespace-pre-line text-amber-950" data-testid="private-details">
              {priv.privateDetails}
            </p>
          )}
        </div>
      )}

      {isFound && <ClaimReview listing={listing} onChanged={onChanged} />}

      {editLocked && (
        <p className="text-sm text-slate-600">
          Editing is locked because this listing has received claims, so its details can&apos;t be
          changed to match one.
        </p>
      )}

      {(canEdit || canClose || canRecover) && !action && (
        <div className="flex flex-wrap gap-3">
          {canEdit && (
            <Link
              to={`/listings/${listing.id}/edit`}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit listing
            </Link>
          )}
          {canRecover && (
            <button
              type="button"
              onClick={() => setAction('recover')}
              className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Mark as recovered
            </button>
          )}
          {canClose && (
            <button
              type="button"
              onClick={() => setAction('close')}
              className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              Close listing
            </button>
          )}
        </div>
      )}

      {action === 'close' && (
        <CloseForm listing={listing} onDone={onChanged} onCancel={() => setAction(null)} />
      )}
      {action === 'recover' && (
        <RecoverConfirm listing={listing} onDone={onChanged} onCancel={() => setAction(null)} />
      )}

      {/* FR-43: only the creator gets this panel; the server also answers 404 to anyone else. */}
      <h3 className="pt-2 font-semibold">Timeline</h3>
      <ActivityList
        path={`/listings/${listing.id}/activity`}
        emptyText="No activity yet."
        linkListings={false}
      />
    </section>
  );
}

function CloseForm({ listing, onDone, onCancel }) {
  const reasonRequired = listing.status === 'CLAIMED';
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useFocusOnMount();

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setFieldError(null);
    if (reasonRequired && !reason.trim()) {
      setFieldError('Give a reason to close a claimed listing');
      return;
    }
    setBusy(true);
    try {
      await api.post(`/listings/${listing.id}/close`, { reason: reason.trim() || undefined });
      onDone();
    } catch (err) {
      setFieldError(err.fields?.reason ?? null);
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-3 rounded-lg border border-red-200 bg-white p-4"
    >
      <h3 ref={headingRef} tabIndex={-1} className="font-semibold focus:outline-none">
        Close this listing?
      </h3>
      <p className="text-sm text-slate-600">
        It will disappear from Browse. You&apos;ll still see it in My listings. This can&apos;t be
        undone.
        {listing.pendingClaimCount > 0 &&
          ` Its ${listing.pendingClaimCount} pending ${
            listing.pendingClaimCount === 1 ? 'claim' : 'claims'
          } will be cancelled.`}
      </p>
      <Alert>{error}</Alert>
      <TextField
        as="textarea"
        rows={2}
        label={reasonRequired ? 'Reason (required)' : 'Reason (optional)'}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={fieldError}
        maxLength={500}
        placeholder={
          reasonRequired ? 'e.g. Claimant never collected' : 'e.g. Handed to campus security'
        }
      />
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
        >
          {busy ? 'Closing…' : 'Close listing'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function RecoverConfirm({ listing, onDone, onCancel }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useFocusOnMount();

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/listings/${listing.id}/recover`);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-indigo-200 bg-white p-4">
      <h3 ref={headingRef} tabIndex={-1} className="font-semibold focus:outline-none">
        Mark as recovered?
      </h3>
      <p className="text-sm text-slate-600">
        {listing.type === 'LOST'
          ? 'Do this once you have your item back.'
          : 'Do this once the owner has collected the item.'}
      </p>
      <Alert>{error}</Alert>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={confirm}
          disabled={busy}
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Mark as recovered'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

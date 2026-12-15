import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { api } from '../lib/api.js';
import { useApiQuery } from '../lib/useApiQuery.js';
import { formatDateTime } from '../lib/listings.js';
import { validateHandover, validateRejectionNote } from '../lib/claims.js';
import { ClaimStatusBadge } from './Badges.jsx';
import ConfirmPanel from './ConfirmPanel.jsx';
import TextField from './TextField.jsx';

/**
 * The finder's review panel (FR-34 to FR-37, US-10). Each claim is shown next
 * to the listing's private details. The data comes from the creator-only
 * GET /api/listings/:id/claims; the server answers 404 to anyone else, so
 * this component is only rendered inside the owner panel.
 */
export default function ClaimReview({ listing, onChanged }) {
  const result = useApiQuery(`/listings/${encodeURIComponent(listing.id)}/claims`);
  // Only one decision form is open at a time: { claimId, action: 'approve' | 'reject' }.
  const [active, setActive] = useState(null);
  const { hash } = useLocation();
  const headingRef = useRef(null);
  const ready = result.status === 'ready';

  // "Review" in Claims to review links to /listings/:id#claims. The browser
  // can't jump there itself: this section only exists once the claims load.
  useEffect(() => {
    if (ready && hash === '#claims') {
      headingRef.current?.scrollIntoView?.({ block: 'start' });
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [ready, hash]);

  return (
    <section id="claims" aria-labelledby="claims-heading" className="space-y-3">
      <h3
        id="claims-heading"
        ref={headingRef}
        tabIndex={-1}
        className="scroll-mt-4 text-lg font-semibold focus:outline-none"
      >
        Claims
      </h3>
      {result.status === 'loading' && <p className="text-sm text-slate-500">Loading claims…</p>}
      {result.status === 'error' && (
        <p role="alert" className="text-sm text-red-700">
          Could not load claims. {result.error.message}
        </p>
      )}
      {result.status === 'ready' && result.data.claims.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
          No claims yet. When someone claims this item, their description appears here next to your
          private details.
        </p>
      )}
      {result.status === 'ready' && result.data.claims.length > 0 && (
        <ul className="space-y-4">
          {result.data.claims.map((claim, index) => (
            <ClaimCard
              key={claim.id}
              number={index + 1}
              claim={claim}
              privateDetails={result.data.privateDetails}
              canDecide={claim.status === 'PENDING' && listing.status === 'OPEN'}
              otherPending={
                result.data.claims.filter((c) => c.status === 'PENDING' && c.id !== claim.id).length
              }
              action={active?.claimId === claim.id ? active.action : null}
              onAction={(action) => setActive(action ? { claimId: claim.id, action } : null)}
              onDecided={onChanged}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function ClaimCard({
  number,
  claim,
  privateDetails,
  canDecide,
  otherPending,
  action,
  onAction,
  onDecided,
}) {
  return (
    <li className="rounded-lg border border-slate-200 bg-white p-4" data-testid="claim-card">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-semibold">Claim {number}</h4>
        <ClaimStatusBadge status={claim.status} />
        <span className="text-sm text-slate-500">Submitted {formatDateTime(claim.createdAt)}</span>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            Your private details
          </p>
          <p className="mt-1 whitespace-pre-line text-sm text-amber-950">{privateDetails}</p>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Claimant&apos;s description
          </p>
          <p className="mt-1 whitespace-pre-line text-sm text-slate-900">
            {claim.identifyingDetails}
          </p>
          {claim.additionalInfo && (
            <p className="mt-2 whitespace-pre-line text-sm text-slate-600">
              {claim.additionalInfo}
            </p>
          )}
        </div>
      </div>

      {claim.status === 'APPROVED' && (
        <div className="mt-3 space-y-1 text-sm text-slate-700">
          {claim.handoverInstructions && (
            <p>
              <span className="font-medium">Your handover instructions:</span>{' '}
              {claim.handoverInstructions}
            </p>
          )}
          {claim.claimant && (
            <p>
              <span className="font-medium">Claimant:</span> {claim.claimant.name} ·{' '}
              <a className="text-indigo-600 underline" href={`mailto:${claim.claimant.email}`}>
                {claim.claimant.email}
              </a>
            </p>
          )}
        </div>
      )}
      {claim.status === 'REJECTED' && claim.rejectionNote && (
        <p className="mt-3 text-sm text-slate-600">Note: {claim.rejectionNote}</p>
      )}

      {canDecide && !action && (
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onAction('approve')}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Approve claim {number}
          </button>
          <button
            type="button"
            onClick={() => onAction('reject')}
            className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            Reject claim {number}
          </button>
        </div>
      )}
      {canDecide && action === 'approve' && (
        <ApproveForm
          claim={claim}
          otherPending={otherPending}
          onCancel={() => onAction(null)}
          onDone={onDecided}
        />
      )}
      {canDecide && action === 'reject' && (
        <RejectForm claim={claim} onCancel={() => onAction(null)} onDone={onDecided} />
      )}
    </li>
  );
}

function ApproveForm({ claim, otherPending, onCancel, onDone }) {
  const [instructions, setInstructions] = useState('');
  const [fieldError, setFieldError] = useState(null);

  return (
    <div className="mt-3">
      <ConfirmPanel
        title="Approve this claim?"
        confirmLabel="Approve and share contact details"
        busyLabel="Approving…"
        onCancel={onCancel}
        onConfirm={async () => {
          const problem = validateHandover(instructions);
          setFieldError(problem);
          if (problem) return false;
          try {
            await api.post(`/claims/${encodeURIComponent(claim.id)}/approve`, {
              handoverInstructions: instructions.trim(),
            });
          } catch (err) {
            if (err.fields?.handoverInstructions) {
              setFieldError(err.fields.handoverInstructions);
              return false;
            }
            throw err;
          }
          onDone();
          return true;
        }}
      >
        <p className="text-sm text-slate-600">
          The listing becomes Claimed and you and the claimant see each other&apos;s name and email.{' '}
          {otherPending > 0 && (
            <strong>
              This will reject the other {otherPending} pending{' '}
              {otherPending === 1 ? 'claim' : 'claims'}.
            </strong>
          )}{' '}
          This can&apos;t be undone.
        </p>
        <TextField
          as="textarea"
          rows={3}
          label="Handover instructions"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          error={fieldError}
          hint="Where and when to collect it. 10–500 characters. Only the approved claimant sees this."
          maxLength={500}
          placeholder="e.g. Collect from the library front desk, Mon–Fri 10–5"
        />
      </ConfirmPanel>
    </div>
  );
}

function RejectForm({ claim, onCancel, onDone }) {
  const [note, setNote] = useState('');
  const [fieldError, setFieldError] = useState(null);

  return (
    <div className="mt-3">
      <ConfirmPanel
        title="Reject this claim?"
        confirmLabel="Reject claim"
        busyLabel="Rejecting…"
        tone="red"
        onCancel={onCancel}
        onConfirm={async () => {
          const problem = validateRejectionNote(note);
          setFieldError(problem);
          if (problem) return false;
          await api.post(`/claims/${encodeURIComponent(claim.id)}/reject`, {
            note: note.trim() || undefined,
          });
          onDone();
          return true;
        }}
      >
        <p className="text-sm text-slate-600">
          The claimant sees the rejection and your note. They can&apos;t claim this item again.
        </p>
        <TextField
          as="textarea"
          rows={2}
          label="Note to the claimant (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          error={fieldError}
          maxLength={500}
        />
      </ConfirmPanel>
    </div>
  );
}

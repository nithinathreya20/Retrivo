import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../lib/api.js';
import { useApiQuery } from '../lib/useApiQuery.js';
import { formatDateTime } from '../lib/listings.js';
import { ClaimStatusBadge } from './Badges.jsx';
import ConfirmPanel from './ConfirmPanel.jsx';
import HandoverDetails from './HandoverDetails.jsx';

/** The viewer's own claim on a listing (FR-27, FR-32, FR-33, FR-37). */
export default function MyClaimPanel({ claimId, onChanged }) {
  const result = useApiQuery(`/claims/${encodeURIComponent(claimId)}`);
  const [withdrawing, setWithdrawing] = useState(false);

  if (result.status === 'loading') {
    return <p className="mt-6 text-sm text-slate-500">Loading your claim…</p>;
  }
  if (result.status === 'error') {
    return (
      <p role="alert" className="mt-6 text-sm text-red-700">
        Could not load your claim. <Link to="/me/claims">See My claims</Link>.
      </p>
    );
  }
  const { claim } = result.data;

  return (
    <section
      aria-labelledby="my-claim"
      className="mt-6 space-y-3 rounded-lg border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="my-claim" className="text-lg font-semibold">
          Your claim
        </h2>
        <ClaimStatusBadge status={claim.status} />
      </div>
      <p className="text-sm text-slate-500">Submitted {formatDateTime(claim.createdAt)}</p>
      <div>
        <p className="text-sm font-medium text-slate-700">What you described</p>
        <p className="mt-1 whitespace-pre-line text-slate-800">{claim.identifyingDetails}</p>
        {claim.additionalInfo && (
          <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{claim.additionalInfo}</p>
        )}
      </div>

      {claim.status === 'PENDING' && (
        <p className="text-sm text-slate-600">The finder hasn&apos;t decided yet.</p>
      )}
      {claim.status === 'REJECTED' && (
        <p className="text-sm text-slate-700">
          The finder rejected this claim{claim.rejectionNote ? `: “${claim.rejectionNote}”` : '.'}
        </p>
      )}
      {claim.status === 'APPROVED' && !claim.handover && (
        <p className="text-sm text-slate-700">
          Your claim was approved, but this listing is no longer active.
        </p>
      )}
      <HandoverDetails handover={claim.handover} />

      {claim.status === 'PENDING' && !withdrawing && (
        <button
          type="button"
          onClick={() => setWithdrawing(true)}
          className="rounded-md border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
        >
          Withdraw claim
        </button>
      )}
      {withdrawing && (
        <ConfirmPanel
          title="Withdraw this claim?"
          confirmLabel="Withdraw claim"
          busyLabel="Withdrawing…"
          tone="red"
          onCancel={() => setWithdrawing(false)}
          onConfirm={async () => {
            await api.post(`/claims/${encodeURIComponent(claim.id)}/withdraw`);
            onChanged();
          }}
        >
          <p className="text-sm text-slate-600">You won&apos;t be able to claim this item again.</p>
        </ConfirmPanel>
      )}
    </section>
  );
}

import { STATUS_LABEL, TYPE_LABEL } from '../lib/listings.js';
import { CLAIM_STATUS_LABEL } from '../lib/claims.js';

const STATUS_TONE = {
  OPEN: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  CLAIMED: 'bg-amber-50 text-amber-800 ring-amber-200',
  RECOVERED: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  CLOSED: 'bg-slate-100 text-slate-700 ring-slate-300',
  REMOVED: 'bg-red-50 text-red-800 ring-red-200',
};

const base =
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset';

/** Status is always written out, never shown by colour alone (NFR-U2, FR-63). */
export function StatusBadge({ status }) {
  return (
    <span className={`${base} ${STATUS_TONE[status] ?? STATUS_TONE.CLOSED}`}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function TypeBadge({ type }) {
  const tone =
    type === 'FOUND'
      ? 'bg-sky-50 text-sky-800 ring-sky-200'
      : 'bg-rose-50 text-rose-800 ring-rose-200';
  return <span className={`${base} ${tone}`}>{TYPE_LABEL[type] ?? type}</span>;
}

const CLAIM_TONE = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  REJECTED: 'bg-red-50 text-red-800 ring-red-200',
  WITHDRAWN: 'bg-slate-100 text-slate-700 ring-slate-300',
  CANCELLED: 'bg-slate-100 text-slate-700 ring-slate-300',
};

/** Claim status, written out in words with "Claim" so it isn't confused with the listing's (FR-63). */
export function ClaimStatusBadge({ status }) {
  return (
    <span className={`${base} ${CLAIM_TONE[status] ?? CLAIM_TONE.CANCELLED}`}>
      Claim {(CLAIM_STATUS_LABEL[status] ?? status).toLowerCase()}
    </span>
  );
}

/** Account status for the admin user list (FR-56), in words. */
export function UserStatusBadge({ status }) {
  const tone =
    status === 'SUSPENDED'
      ? 'bg-red-50 text-red-800 ring-red-200'
      : 'bg-emerald-50 text-emerald-800 ring-emerald-200';
  return (
    <span className={`${base} ${tone}`}>{status === 'SUSPENDED' ? 'Suspended' : 'Active'}</span>
  );
}

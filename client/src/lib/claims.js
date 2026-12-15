/**
 * Claim labels and client-side checks that mirror
 * server/src/validators/claim.schemas.js (FR-62). The server validates again.
 */
export const CLAIM_STATUS_LABEL = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  CANCELLED: 'Cancelled',
};

function lengthProblem(value, label, min, max) {
  const length = value.trim().length;
  if (!length) return min > 0 ? `${label} is required` : null;
  if (length < min) return `${label} must be at least ${min} characters`;
  if (length > max) return `${label} must be at most ${max} characters`;
  return null;
}

/** Claim form (FR-30): identifying details 20–1000, additional info up to 500. */
export function validateClaim({ identifyingDetails, additionalInfo }) {
  const errors = {};
  const details = lengthProblem(identifyingDetails, 'Identifying details', 20, 1000);
  if (details) errors.identifyingDetails = details;
  const extra = lengthProblem(additionalInfo, 'Additional info', 0, 500);
  if (extra) errors.additionalInfo = extra;
  return errors;
}

/** Approve (FR-36): handover instructions 10–500. */
export function validateHandover(text) {
  return lengthProblem(text, 'Handover instructions', 10, 500);
}

/** Reject (FR-35): optional note up to 500. */
export function validateRejectionNote(text) {
  return lengthProblem(text, 'Note', 0, 500);
}

import { api } from './api.js';

/**
 * Admin moderation helpers (FR-50 to FR-55). The server enforces the ADMIN
 * role on every call and never sends private details or verification text
 * (A9), so nothing here can show them.
 */

/** Every listing status, in lifecycle order: admins can filter by any of them (FR-50). */
export const ADMIN_STATUSES = ['OPEN', 'CLAIMED', 'RECOVERED', 'CLOSED', 'REMOVED'];

/** Activity actions in plain words (FR-52). */
export const ACTION_LABEL = {
  LISTING_CREATED: 'created listing',
  LISTING_UPDATED: 'edited listing',
  LISTING_CLOSED: 'closed listing',
  LISTING_RECOVERED: 'marked as recovered',
  LISTING_REMOVED: 'removed listing',
  CLAIM_SUBMITTED: 'submitted a claim on',
  CLAIM_APPROVED: 'approved a claim on',
  CLAIM_REJECTED: 'rejected a claim on',
  CLAIM_WITHDRAWN: 'withdrew a claim on',
  CLAIM_CANCELLED: 'cancelled a claim on',
  USER_SUSPENDED: 'suspended',
  USER_REINSTATED: 'reinstated',
};

/** Why the system changed a claim automatically. */
export const CAUSE_LABEL = {
  ANOTHER_CLAIM_APPROVED: 'another claim was approved',
  LISTING_CLOSED: 'the listing was closed',
  LISTING_REMOVED: 'the listing was removed by a moderator',
};

export const REMOVAL_REASON_MIN = 3;
export const REMOVAL_REASON_MAX = 500;

/** Mirrors removeListingSchema on the server (also used for suspension); the server checks again. */
export function validateRemovalReason(reason, missing = 'Give a reason for removing this listing') {
  const length = reason.trim().length;
  if (length === 0) return missing;
  if (length < REMOVAL_REASON_MIN) {
    return `Reason must be at least ${REMOVAL_REASON_MIN} characters`;
  }
  if (length > REMOVAL_REASON_MAX) {
    return `Reason must be at most ${REMOVAL_REASON_MAX} characters`;
  }
  return null;
}

/** POST /api/admin/listings/:id/remove. Resolves to the updated admin detail. */
export function removeListing(id, reason) {
  return api.post(`/admin/listings/${id}/remove`, { reason: reason.trim() });
}

/** POST /api/admin/users/:id/suspend (FR-57). The server refuses yourself (400) and admins (403). */
export function suspendUser(id, reason) {
  return api.post(`/admin/users/${id}/suspend`, { reason: reason.trim() });
}

/** POST /api/admin/users/:id/reinstate (FR-57). */
export function reinstateUser(id) {
  return api.post(`/admin/users/${id}/reinstate`, {});
}

/**
 * Explicit allowlists for claims (NFR-P2, FR-39). Each reader gets its own
 * shape, and none includes another user's id:
 * - the claimant sees their own claim text, the decision, and a minimal
 *   listing summary, but never the listing's private details (US-09 AC5);
 * - the listing creator sees the claim text to compare it with their private
 *   details, which only the review endpoint adds;
 * - there is no admin claim serializer with claim text (A9).
 * `contact` is passed by the service only when FR-37 allows it.
 */
import { toPrivateDetails } from './listing.serializer.js';

const VISIBLE_STATUSES = new Set(['OPEN', 'CLAIMED', 'RECOVERED']);

/** Title, type and status only, always shown to the claimant even if the listing closes (R-7). */
function toListingSummary(listing) {
  if (!listing) return null;
  return {
    id: String(listing._id),
    title: listing.title,
    type: listing.type,
    status: listing.status,
    // Whether the listing's detail page will open for this user.
    viewable: VISIBLE_STATUSES.has(listing.status),
  };
}

const toContact = (user) => (user ? { name: user.name, email: user.email } : null);

function baseClaim(claim) {
  return {
    id: String(claim._id),
    status: claim.status,
    identifyingDetails: claim.identifyingDetails,
    additionalInfo: claim.additionalInfo ?? null,
    rejectionNote: claim.status === 'REJECTED' ? (claim.rejectionNote ?? null) : null,
    createdAt: claim.createdAt,
    decidedAt: claim.decidedAt ?? null,
  };
}

/** The claimant's view (My claims, their claim panel). */
export function toClaimantClaim(claim, listing, contact = null) {
  return {
    ...baseClaim(claim),
    listing: toListingSummary(listing),
    // FR-37, R-10: only for an APPROVED claim while the listing is CLAIMED or RECOVERED.
    handover: contact
      ? { instructions: claim.handoverInstructions ?? null, finder: toContact(contact) }
      : null,
  };
}

/** The listing creator's view of one claim. */
export function toOwnerClaim(claim, contact = null) {
  return {
    ...baseClaim(claim),
    // The creator wrote these instructions, so they always see them.
    handoverInstructions: claim.handoverInstructions ?? null,
    // FR-37: the approved claimant's name and email; null for everyone else.
    claimant: toContact(contact),
  };
}

/** The review panel: private details next to every claim (FR-34). */
export function toClaimReview({ listing, claims }) {
  return {
    listing: { id: String(listing._id), status: listing.status, type: listing.type },
    ...toPrivateDetails(listing),
    claims: claims.map(({ claim, contact }) => toOwnerClaim(claim, contact)),
  };
}

/** A "Claims to review" row: which listing, and when. No claim text. */
export function toReviewQueueItem(claim) {
  return {
    id: String(claim._id),
    status: claim.status,
    createdAt: claim.createdAt,
    listing: toListingSummary(claim.listing),
  };
}

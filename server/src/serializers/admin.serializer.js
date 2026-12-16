import { toFieldLabels } from './activity.serializer.js';

/**
 * Admin responses (A9, FR-55). Explicit allowlists, like every serializer, and
 * deliberately built without spreading another serializer: nothing here can
 * ever carry privateDetails, identifyingDetails, additionalInfo,
 * handoverInstructions or rejectionNote, even if a query loaded them.
 */

const toCalendarDate = (date) => (date ? new Date(date).toISOString().slice(0, 10) : null);

/** A populated user reference: name and email for moderation, nothing else. */
function toPerson(user) {
  if (!user || !user._id) return null;
  return { id: String(user._id), name: user.name, email: user.email };
}

/** A row in the admin listing table. */
export function toAdminListingSummary(listing) {
  return {
    id: String(listing._id),
    type: listing.type,
    title: listing.title,
    category: listing.category,
    location: listing.location,
    eventDate: toCalendarDate(listing.eventDate),
    status: listing.status,
    pendingClaimCount: listing.pendingClaimCount ?? 0,
    createdAt: listing.createdAt,
  };
}

/** The admin detail view: public fields, moderation fields, the creator, and claim statuses. */
export function toAdminListingDetail({ listing, claims }) {
  return {
    listing: {
      id: String(listing._id),
      type: listing.type,
      title: listing.title,
      description: listing.description,
      category: listing.category,
      location: listing.location,
      eventDate: toCalendarDate(listing.eventDate),
      status: listing.status,
      createdAt: listing.createdAt,
      updatedAt: listing.updatedAt,
      claimCount: listing.claimCount ?? 0,
      pendingClaimCount: listing.pendingClaimCount ?? 0,
      closedReason: listing.closedReason ?? null,
      closedAt: listing.closedAt ?? null,
      removedReason: listing.removedReason ?? null,
      removedAt: listing.removedAt ?? null,
      creator: toPerson(listing.createdBy),
    },
    claims: claims.map((claim) => ({
      id: String(claim._id),
      status: claim.status,
      createdAt: claim.createdAt,
      updatedAt: claim.updatedAt,
      decidedAt: claim.decidedAt ?? null,
      claimant: toPerson(claim.claimant),
    })),
  };
}

/** A row in the admin user list (FR-56). Never the password hash or suspension reason. */
export function toAdminUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
  };
}

/** One entry of the platform activity feed (FR-52). Entries never hold private text (FR-42). */
export function toAdminActivity(entry) {
  return {
    id: String(entry._id),
    action: entry.action,
    createdAt: entry.createdAt,
    actor: entry.actor?._id
      ? { id: String(entry.actor._id), name: entry.actor.name, role: entry.actor.role }
      : null,
    listingId: entry.listing ? String(entry.listing) : null,
    claimId: entry.claim ? String(entry.claim) : null,
    targetUser: entry.targetUser?._id
      ? { id: String(entry.targetUser._id), name: entry.targetUser.name }
      : null,
    listingTitle: entry.metadata?.listingTitle ?? null,
    listingType: entry.metadata?.listingType ?? null,
    changedFields: toFieldLabels(entry.metadata?.changedFields),
    cause: entry.metadata?.cause ?? null,
  };
}

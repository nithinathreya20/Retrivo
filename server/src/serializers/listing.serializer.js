/**
 * Explicit allowlists for listings (NFR-P2). There is deliberately no
 * serializer that combines public fields with privateDetails: private details
 * leave the API only through toPrivateDetails, on the creator-only endpoint.
 * `createdBy` is never sent either, so listings can't be linked to a reporter
 * or to each other (A4).
 */

/** Dates of loss or find are calendar dates: "2026-12-14". */
function toCalendarDate(date) {
  return date ? new Date(date).toISOString().slice(0, 10) : null;
}

/** What any signed-in user may see: Browse cards and the public detail page. */
export function toPublicListing(listing) {
  return {
    id: String(listing._id),
    type: listing.type,
    title: listing.title,
    description: listing.description,
    category: listing.category,
    location: listing.location,
    eventDate: toCalendarDate(listing.eventDate),
    status: listing.status,
    createdAt: listing.createdAt,
  };
}

/** The creator's view in My listings and on their own detail page. Still no private details. */
export function toOwnerListing(listing) {
  return {
    ...toPublicListing(listing),
    updatedAt: listing.updatedAt,
    // Counts only, never claim content. claimCount > 0 locks editing (R-4).
    claimCount: listing.claimCount ?? 0,
    pendingClaimCount: listing.pendingClaimCount ?? 0,
    claimedAt: listing.claimedAt ?? null,
    closedReason: listing.closedReason ?? null,
    closedAt: listing.closedAt ?? null,
    recoveredAt: listing.recoveredAt ?? null,
    removedReason: listing.removedReason ?? null,
  };
}

/** Creator-only (FR-12). LOST listings have none, so this is null for them. */
export function toPrivateDetails(listing) {
  return { privateDetails: listing.privateDetails ?? null };
}

export function toListingPage({ items, page, limit, total }, serialize) {
  const totalPages = Math.ceil(total / limit);
  return {
    items: items.map(serialize),
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
  };
}

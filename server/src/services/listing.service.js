import { Listing, LISTING_STATUS, LISTING_TYPES } from '../models/Listing.js';
import { ACTIVITY_ACTIONS } from '../models/ActivityLog.js';
import { recordActivity } from './activity.service.js';
import { cancelPendingClaims, findMyClaim } from './claim.service.js';
import { withTransaction } from '../db/transaction.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId } from '../utils/objectId.js';

const NOT_FOUND = 'Listing not found';
const EDIT_LOCKED = 'This listing has received claims, so it can no longer be edited';

/** Statuses anyone signed in can open. CLOSED and REMOVED are visible to their creator only. */
const PUBLICLY_VISIBLE = new Set([
  LISTING_STATUS.OPEN,
  LISTING_STATUS.CLAIMED,
  LISTING_STATUS.RECOVERED,
]);

/** Treats user search text as plain characters, never as a pattern (FR-21, NFR-S8). */
export function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const isCreator = (listing, user) => String(listing.createdBy) === String(user._id);

/**
 * Loads a listing the user created, or throws 404. Someone else's listing gets
 * the same 404 as a missing one, so its existence isn't revealed (NFR-S5).
 */
async function findOwnListing(id, user, { withPrivate = false, session } = {}) {
  assertObjectId(id, NOT_FOUND);
  const query = Listing.findOne({ _id: id, createdBy: user._id }).session(session ?? null);
  if (withPrivate) query.select('+privateDetails');
  const listing = await query;
  if (!listing) throw AppError.notFound(NOT_FOUND);
  return listing;
}

/**
 * Applies a status change only if the listing is still in `fromStatus` (and
 * matches `extraFilter`), so two simultaneous requests can't both succeed
 * (NFR-D1). Returns the updated listing.
 */
async function transition(listing, fromStatus, update, session, extraFilter = {}) {
  const updated = await Listing.findOneAndUpdate(
    { _id: listing._id, createdBy: listing.createdBy, status: fromStatus, ...extraFilter },
    { $set: update },
    { returnDocument: 'after', runValidators: true, session },
  );
  if (!updated) throw AppError.conflict('This listing has changed. Reload and try again.');
  return updated;
}

/** FR-10, FR-11. The creator and status come from the server, never from input (R-16). */
export async function createListing(user, input) {
  return withTransaction(async (session) => {
    const [listing] = await Listing.create(
      [
        {
          ...input,
          status: LISTING_STATUS.OPEN,
          createdBy: user._id,
          creatorSuspended: false,
        },
      ],
      { session },
    );
    await recordActivity(
      {
        action: ACTIVITY_ACTIONS.LISTING_CREATED,
        actor: user._id,
        listing,
        participants: [user._id],
      },
      session,
    );
    return listing;
  });
}

/**
 * The Browse filter and sort (FR-20 to FR-24). Every condition is ANDed: a
 * keyword, filters and a date range narrow the results together. User text is
 * regex-escaped (A13); values were validated by browseQuerySchema, so none can
 * be a MongoDB operator. Exported for tests, scripts/explain-browse.js and the
 * admin list (FR-50), which passes `forAdmin`: any status or none (every
 * status), and suspended users' open listings included.
 */
export function buildBrowseQuery(
  { q, type, category, location, status, from, to, sort },
  { forAdmin = false } = {},
) {
  const filter = {};
  if (status) filter.status = status;
  // R-11: open listings from suspended creators are hidden, except from admins.
  if (status === LISTING_STATUS.OPEN && !forAdmin) filter.creatorSuspended = false;
  if (type) filter.type = type;
  if (category) filter.category = category;
  if (location) filter.location = new RegExp(escapeRegex(location), 'i');
  if (from || to) {
    // eventDate is stored as UTC midnight, so an inclusive range on dates works.
    filter.eventDate = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  }
  if (q) {
    // Every word must appear somewhere (title, description or location), in any
    // order and not necessarily together: "blue bottle" finds "Blue water bottle".
    const words = q.split(/\s+/).filter(Boolean);
    const clauses = words.map((word) => {
      const pattern = new RegExp(escapeRegex(word), 'i');
      return { $or: [{ title: pattern }, { description: pattern }, { location: pattern }] };
    });
    if (clauses.length === 1) Object.assign(filter, clauses[0]);
    else if (clauses.length > 1) filter.$and = clauses;
  }
  // _id breaks ties between equal createdAt values, so pages never overlap.
  const direction = sort === 'oldest' ? 1 : -1;
  return { filter, sort: { createdAt: direction, _id: direction } };
}

export async function browseListings(params) {
  const { filter, sort } = buildBrowseQuery(params);
  return paginate(filter, sort, params.page, params.limit);
}

/** My listings (FR-17): every status, newest first. */
export function listMyListings(user, { page, limit }) {
  return paginate({ createdBy: user._id }, { createdAt: -1, _id: -1 }, page, limit);
}

export async function paginate(filter, sort, page, limit) {
  const [items, total] = await Promise.all([
    Listing.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Listing.countDocuments(filter),
  ]);
  return { items, page, limit, total };
}

/**
 * Public detail (FR-26). Open, claimed and recovered listings are visible to
 * every signed-in user; closed and removed ones only to their creator. Other
 * users also get their own claim's id and status, if any (FR-27).
 */
export async function getListing(id, user) {
  assertObjectId(id, NOT_FOUND);
  const listing = await Listing.findById(id).lean();
  if (!listing) throw AppError.notFound(NOT_FOUND);
  const owner = isCreator(listing, user);
  if (!owner && !PUBLICLY_VISIBLE.has(listing.status)) throw AppError.notFound(NOT_FOUND);
  const myClaim = owner ? null : await findMyClaim(listing._id, user);
  return { listing, isOwner: owner, myClaim };
}

/** FR-12: the only read path for private details. Anyone but the creator (admins included) gets 404. */
export function getPrivateDetails(id, user) {
  return findOwnListing(id, user, { withPrivate: true });
}

/**
 * Edit (FR-13): only while OPEN and before any claim of any status exists
 * (R-4), so a finder can't rewrite the private details to match a claim they
 * have read. Only the fields that passed validation are written, so the owner,
 * type and status can't be changed (mass assignment).
 */
export async function updateListing(id, user, changes) {
  const listing = await findOwnListing(id, user);
  if (listing.type === LISTING_TYPES.LOST && changes.privateDetails !== undefined) {
    throw AppError.validation({ privateDetails: 'Lost listings have no private details' });
  }
  if (listing.status !== LISTING_STATUS.OPEN) {
    throw AppError.conflict('Only open listings can be edited');
  }
  if (listing.claimCount > 0) throw AppError.conflict(EDIT_LOCKED);

  return withTransaction(async (session) => {
    // A claim submitted meanwhile increments claimCount on this document, so
    // the edit and the claim can't both commit.
    const updated = await transition(listing, LISTING_STATUS.OPEN, changes, session, {
      claimCount: { $not: { $gt: 0 } },
    });
    await recordActivity(
      {
        action: ACTIVITY_ACTIONS.LISTING_UPDATED,
        actor: user._id,
        listing: updated,
        participants: [user._id],
        changedFields: Object.keys(changes),
      },
      session,
    );
    return updated;
  });
}

/**
 * Close (FR-14). OPEN: reason optional. CLAIMED: reason required (R-3).
 * Listings are never hard-deleted (NFR-D5); this is the "delete" for creators.
 * In the same transaction every PENDING claim becomes CANCELLED; an APPROVED
 * claim stays APPROVED for the record (R-3).
 */
export async function closeListing(id, user, { reason }) {
  const listing = await findOwnListing(id, user);
  if (listing.status === LISTING_STATUS.CLAIMED && !reason) {
    throw AppError.validation({ reason: 'Give a reason to close a claimed listing' });
  }
  if (![LISTING_STATUS.OPEN, LISTING_STATUS.CLAIMED].includes(listing.status)) {
    throw AppError.conflict('Only open or claimed listings can be closed');
  }

  return withTransaction(async (session) => {
    const updated = await transition(
      listing,
      listing.status,
      {
        status: LISTING_STATUS.CLOSED,
        closedAt: new Date(),
        pendingClaimCount: 0,
        ...(reason && { closedReason: reason }),
      },
      session,
    );
    await cancelPendingClaims(updated, user._id, session);
    await recordActivity(
      {
        action: ACTIVITY_ACTIONS.LISTING_CLOSED,
        actor: user._id,
        listing: updated,
        participants: [user._id],
      },
      session,
    );
    return updated;
  });
}

/** Recover: LOST from OPEN (FR-15), FOUND from CLAIMED after the handover (FR-16). */
export async function recoverListing(id, user) {
  const listing = await findOwnListing(id, user);
  const from = listing.type === LISTING_TYPES.LOST ? LISTING_STATUS.OPEN : LISTING_STATUS.CLAIMED;
  if (listing.status !== from) {
    throw AppError.conflict(
      listing.type === LISTING_TYPES.LOST
        ? 'Only open lost listings can be marked recovered'
        : 'A found listing can be marked recovered only after a claim is approved',
    );
  }

  return withTransaction(async (session) => {
    const updated = await transition(
      listing,
      from,
      { status: LISTING_STATUS.RECOVERED, recoveredAt: new Date() },
      session,
    );
    await recordActivity(
      {
        action: ACTIVITY_ACTIONS.LISTING_RECOVERED,
        actor: user._id,
        listing: updated,
        participants: [user._id],
      },
      session,
    );
    return updated;
  });
}

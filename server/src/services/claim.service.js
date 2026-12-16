import {
  ANOTHER_CLAIM_APPROVED_NOTE,
  Claim,
  CLAIM_STATUS,
  MAX_PENDING_CLAIMS,
} from '../models/Claim.js';
import { Listing, LISTING_STATUS, LISTING_TYPES } from '../models/Listing.js';
import { User, USER_STATUS } from '../models/User.js';
import { ACTIVITY_ACTIONS, ACTIVITY_CAUSES } from '../models/ActivityLog.js';
import { recordActivities, recordActivity } from './activity.service.js';
import { withTransaction } from '../db/transaction.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId } from '../utils/objectId.js';

const CLAIM_NOT_FOUND = 'Claim not found';
const LISTING_NOT_FOUND = 'Listing not found';
const MESSAGES = Object.freeze({
  ownListing: "You can't claim your own listing",
  lostListing:
    "Lost listings are notices and can't be claimed. If you found this item, report it as found.",
  notAccepting: 'This listing is no longer accepting claims',
  alreadyClaimed: 'You have already claimed this item. Each user can claim an item once.',
  tooMany: 'This item has too many pending claims. Please try again later.',
  alreadyDecided: 'This claim has already been decided. Reload to see its status.',
  listingChanged: 'This listing is no longer open. Reload to see what changed.',
  suspendedClaimant:
    "This claimant's account is suspended, so the claim can't be approved. You can reject it.",
  notTheFinder: 'Only the finder can decide on this claim',
  notPending: 'Only pending claims can be withdrawn',
});

/** The private claim fields, which are `select: false` on the model. */
const PRIVATE_FIELDS = '+identifyingDetails +additionalInfo +handoverInstructions +rejectionNote';
/** Statuses anyone signed in can open (same rule as the listing detail page). */
const VISIBLE_STATUSES = new Set([
  LISTING_STATUS.OPEN,
  LISTING_STATUS.CLAIMED,
  LISTING_STATUS.RECOVERED,
]);
const DUPLICATE_KEY = 11000;

const same = (a, b) => String(a) === String(b);

/**
 * FR-37, R-10: the finder and the approved claimant see each other's name and
 * email, and the claimant sees the handover instructions, only while the
 * listing is CLAIMED or RECOVERED. Nobody else ever does.
 */
export function canSeeContacts(listing, claim) {
  return (
    claim.status === CLAIM_STATUS.APPROVED &&
    (listing.status === LISTING_STATUS.CLAIMED || listing.status === LISTING_STATUS.RECOVERED)
  );
}

/** "Can this user see the listing at all": creators always, others only while visible. */
function isVisibleTo(listing, user) {
  return same(listing.createdBy, user._id) || VISIBLE_STATUSES.has(listing.status);
}

/**
 * Submit a claim (FR-30, FR-31, US-09). Runs in one transaction:
 *   1. The listing is still an OPEN FOUND listing by someone else, with fewer
 *      than 10 pending claims: one conditional update that also increments
 *      its claim counters. Simultaneous submissions all write this document,
 *      so the cap can't be overshot.
 *   2. No claim by this user exists on the listing yet. Checked again here,
 *      after step 1: simultaneous submissions all write the listing, so they
 *      take turns, and the one that retries sees the claim the other committed.
 *   3. The claim is inserted. The unique (listing, claimant) index is a second
 *      guard against a duplicate (A8), in case the check above is ever bypassed.
 *   4. The activity entry.
 * The checks before the transaction only give clearer messages; the
 * conditional update, the in-transaction check and the unique index are what
 * enforce the rules (Code0 CL-1).
 */
export async function submitClaim(listingId, user, input) {
  assertObjectId(listingId, LISTING_NOT_FOUND);
  const listing = await Listing.findById(listingId).lean();
  if (!listing || !isVisibleTo(listing, user)) throw AppError.notFound(LISTING_NOT_FOUND);
  if (same(listing.createdBy, user._id)) throw AppError.forbidden(MESSAGES.ownListing);
  if (listing.type !== LISTING_TYPES.FOUND) throw AppError.conflict(MESSAGES.lostListing);
  if (listing.status !== LISTING_STATUS.OPEN) throw AppError.conflict(MESSAGES.notAccepting);
  if (await Claim.exists({ listing: listing._id, claimant: user._id })) {
    throw AppError.conflict(MESSAGES.alreadyClaimed);
  }

  try {
    return await withTransaction(async (session) => {
      const updated = await Listing.findOneAndUpdate(
        {
          _id: listing._id,
          type: LISTING_TYPES.FOUND,
          status: LISTING_STATUS.OPEN,
          createdBy: { $ne: user._id },
          // $not also matches a listing saved before the counter existed.
          pendingClaimCount: { $not: { $gte: MAX_PENDING_CLAIMS } },
        },
        { $inc: { claimCount: 1, pendingClaimCount: 1 } },
        { returnDocument: 'after', session },
      );
      if (!updated) {
        const current = await Listing.findById(listing._id).session(session).lean();
        throw AppError.conflict(
          current?.status === LISTING_STATUS.OPEN ? MESSAGES.tooMany : MESSAGES.notAccepting,
        );
      }
      if (await Claim.exists({ listing: updated._id, claimant: user._id }).session(session)) {
        throw AppError.conflict(MESSAGES.alreadyClaimed);
      }

      // Only validated fields from the body; claimant, listing and status are
      // set here (R-16, US-09 AC8).
      const [claim] = await Claim.create(
        [
          {
            listing: updated._id,
            listingOwner: updated.createdBy,
            claimant: user._id,
            identifyingDetails: input.identifyingDetails,
            additionalInfo: input.additionalInfo,
            status: CLAIM_STATUS.PENDING,
          },
        ],
        { session },
      );

      await recordActivity(
        {
          action: ACTIVITY_ACTIONS.CLAIM_SUBMITTED,
          actor: user._id,
          listing: updated,
          claim,
          participants: [user._id, updated.createdBy],
        },
        session,
      );
      return { claim, listing: updated };
    });
  } catch (err) {
    if (err?.code === DUPLICATE_KEY) throw AppError.conflict(MESSAGES.alreadyClaimed);
    throw err;
  }
}

/**
 * Loads a claim for a finder's decision. The listing creator may decide; the
 * claimant can see the claim but not decide on it (403); anyone else,
 * admins included, gets the same 404 as for a missing claim (NFR-S5, A9).
 */
async function loadForDecision(claimId, user) {
  assertObjectId(claimId, CLAIM_NOT_FOUND);
  const claim = await Claim.findById(claimId).lean();
  if (!claim) throw AppError.notFound(CLAIM_NOT_FOUND);
  if (same(claim.listingOwner, user._id)) return claim;
  if (same(claim.claimant, user._id)) throw AppError.forbidden(MESSAGES.notTheFinder);
  throw AppError.notFound(CLAIM_NOT_FOUND);
}

/**
 * Approve (FR-36, A7, US-10 AC4–AC8). One transaction; if any step fails,
 * every write is rolled back and the caller gets 409:
 *   1+5. Listing OPEN -> CLAIMED, only if it is still OPEN and still this
 *        user's. This write is the lock: two approvals on one listing both
 *        write this document, so MongoDB lets only one commit. The other's
 *        transaction is retried by the driver, finds the listing CLAIMED and
 *        fails with 409. A stale decision is never applied.
 *   2+3. This claim PENDING -> APPROVED, only if it is still PENDING.
 *   4.   Every other PENDING claim -> REJECTED with a system note.
 *   6.   Activity entries for the approval and each automatic rejection.
 * A suspended claimant can't be approved (R-11).
 */
export async function approveClaim(claimId, user, { handoverInstructions }) {
  const claim = await loadForDecision(claimId, user);
  if (claim.status !== CLAIM_STATUS.PENDING) throw AppError.conflict(MESSAGES.alreadyDecided);

  return withTransaction(async (session) => {
    const claimant = await User.findById(claim.claimant)
      .select('name email status')
      .session(session)
      .lean();
    if (!claimant || claimant.status === USER_STATUS.SUSPENDED) {
      throw AppError.conflict(MESSAGES.suspendedClaimant);
    }

    const now = new Date();
    const listing = await Listing.findOneAndUpdate(
      { _id: claim.listing, createdBy: user._id, status: LISTING_STATUS.OPEN },
      { $set: { status: LISTING_STATUS.CLAIMED, claimedAt: now, pendingClaimCount: 0 } },
      { returnDocument: 'after', session },
    );
    if (!listing) throw AppError.conflict(MESSAGES.listingChanged);

    const approved = await Claim.findOneAndUpdate(
      { _id: claim._id, listing: listing._id, status: CLAIM_STATUS.PENDING },
      {
        $set: {
          status: CLAIM_STATUS.APPROVED,
          handoverInstructions,
          decidedBy: user._id,
          decidedAt: now,
        },
      },
      { returnDocument: 'after', session },
    ).select(PRIVATE_FIELDS);
    if (!approved) throw AppError.conflict(MESSAGES.alreadyDecided);

    const others = await Claim.find({ listing: listing._id, status: CLAIM_STATUS.PENDING })
      .select('claimant')
      .session(session)
      .lean();
    if (others.length > 0) {
      await Claim.updateMany(
        { _id: { $in: others.map((other) => other._id) }, status: CLAIM_STATUS.PENDING },
        {
          $set: {
            status: CLAIM_STATUS.REJECTED,
            rejectionNote: ANOTHER_CLAIM_APPROVED_NOTE,
            decidedBy: user._id,
            decidedAt: now,
          },
        },
        { session },
      );
    }

    await recordActivity(
      {
        action: ACTIVITY_ACTIONS.CLAIM_APPROVED,
        actor: user._id,
        listing,
        claim: approved,
        participants: [user._id, approved.claimant],
      },
      session,
    );
    await recordActivities(
      others.map((other) => ({
        action: ACTIVITY_ACTIONS.CLAIM_REJECTED,
        actor: user._id,
        listing,
        claim: other,
        participants: [user._id, other.claimant],
        cause: ACTIVITY_CAUSES.ANOTHER_CLAIM_APPROVED,
      })),
      session,
    );

    return { claim: approved, listing, claimant };
  });
}

/**
 * Reject (FR-35). The claim update is conditional on PENDING, and the listing's
 * pending counter is decremented in the same transaction. That second write
 * also makes a rejection conflict with a simultaneous approve or close on the
 * same listing, so only one of them commits.
 */
export async function rejectClaim(claimId, user, { note }) {
  const claim = await loadForDecision(claimId, user);
  if (claim.status !== CLAIM_STATUS.PENDING) throw AppError.conflict(MESSAGES.alreadyDecided);

  return withTransaction(async (session) => {
    const rejected = await Claim.findOneAndUpdate(
      { _id: claim._id, listingOwner: user._id, status: CLAIM_STATUS.PENDING },
      {
        $set: {
          status: CLAIM_STATUS.REJECTED,
          decidedBy: user._id,
          decidedAt: new Date(),
          ...(note && { rejectionNote: note }),
        },
      },
      { returnDocument: 'after', session },
    ).select(PRIVATE_FIELDS);
    if (!rejected) throw AppError.conflict(MESSAGES.alreadyDecided);

    // Pending claims exist only on OPEN listings: approve and close clear them.
    const listing = await decrementPending(claim.listing, session);
    await recordActivity(
      {
        action: ACTIVITY_ACTIONS.CLAIM_REJECTED,
        actor: user._id,
        listing,
        claim: rejected,
        participants: [user._id, rejected.claimant],
      },
      session,
    );
    return { claim: rejected, listing };
  });
}

/** Withdraw (FR-33, US-12): the claimant's own PENDING claim. Anyone else gets 404. */
export async function withdrawClaim(claimId, user) {
  assertObjectId(claimId, CLAIM_NOT_FOUND);
  const claim = await Claim.findOne({ _id: claimId, claimant: user._id }).lean();
  if (!claim) throw AppError.notFound(CLAIM_NOT_FOUND);
  if (claim.status !== CLAIM_STATUS.PENDING) throw AppError.conflict(MESSAGES.notPending);

  return withTransaction(async (session) => {
    const withdrawn = await Claim.findOneAndUpdate(
      { _id: claim._id, claimant: user._id, status: CLAIM_STATUS.PENDING },
      {
        $set: { status: CLAIM_STATUS.WITHDRAWN, decidedBy: user._id, decidedAt: new Date() },
      },
      { returnDocument: 'after', session },
    ).select(PRIVATE_FIELDS);
    if (!withdrawn) throw AppError.conflict(MESSAGES.notPending);

    const listing = await decrementPending(claim.listing, session);
    await recordActivity(
      {
        action: ACTIVITY_ACTIONS.CLAIM_WITHDRAWN,
        actor: user._id,
        listing,
        claim: withdrawn,
        participants: [user._id, withdrawn.listingOwner],
      },
      session,
    );
    return { claim: withdrawn, listing };
  });
}

async function decrementPending(listingId, session) {
  const listing = await Listing.findOneAndUpdate(
    { _id: listingId, status: LISTING_STATUS.OPEN, pendingClaimCount: { $gt: 0 } },
    { $inc: { pendingClaimCount: -1 } },
    { returnDocument: 'after', session },
  );
  if (!listing) throw AppError.conflict(MESSAGES.listingChanged);
  return listing;
}

/**
 * Cancels every PENDING claim on a listing that is being closed by its creator
 * (FR-14) or removed by an admin (FR-51; pass cause LISTING_REMOVED). Call
 * inside that transaction, after the listing's own conditional update, which
 * also resets pendingClaimCount. Each entry is visible to the listing's
 * creator and that claimant.
 */
export async function cancelPendingClaims(
  listing,
  actorId,
  session,
  { cause = ACTIVITY_CAUSES.LISTING_CLOSED } = {},
) {
  const pending = await Claim.find({ listing: listing._id, status: CLAIM_STATUS.PENDING })
    .select('claimant')
    .session(session)
    .lean();
  if (pending.length === 0) return 0;

  await Claim.updateMany(
    { _id: { $in: pending.map((claim) => claim._id) }, status: CLAIM_STATUS.PENDING },
    { $set: { status: CLAIM_STATUS.CANCELLED, decidedBy: actorId, decidedAt: new Date() } },
    { session },
  );
  await recordActivities(
    pending.map((claim) => ({
      action: ACTIVITY_ACTIONS.CLAIM_CANCELLED,
      actor: actorId,
      listing,
      claim,
      participants: [listing.createdBy, claim.claimant],
      cause,
    })),
    session,
  );
  return pending.length;
}

/**
 * The review panel (FR-34, US-10 AC1): the creator's listing with its private
 * details and every claim on it, oldest first. Anyone else gets 404. The
 * approved claimant's name and email are loaded only when FR-37 allows.
 */
export async function getListingClaims(listingId, user) {
  assertObjectId(listingId, LISTING_NOT_FOUND);
  const listing = await Listing.findOne({ _id: listingId, createdBy: user._id })
    .select('+privateDetails')
    .lean();
  if (!listing) throw AppError.notFound(LISTING_NOT_FOUND);

  const claims = await Claim.find({ listing: listing._id })
    .select(PRIVATE_FIELDS)
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const approved = claims.find((claim) => canSeeContacts(listing, claim));
  const approvedClaimant = approved
    ? await User.findById(approved.claimant).select('name email').lean()
    : null;

  return {
    listing,
    claims: claims.map((claim) => ({
      claim,
      contact: claim === approved ? approvedClaimant : null,
    })),
  };
}

/** My claims (FR-32): newest first, each with a minimal listing summary (R-7). */
export async function listMyClaims(user, { page, limit }) {
  const filter = { claimant: user._id };
  const [claims, total] = await Promise.all([
    Claim.find(filter)
      .select(PRIVATE_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: 'listing', select: 'title type status createdBy' })
      .lean(),
    Claim.countDocuments(filter),
  ]);

  // Finder contacts only for approved claims whose listing is CLAIMED or RECOVERED.
  const finderIds = claims
    .filter((claim) => claim.listing && canSeeContacts(claim.listing, claim))
    .map((claim) => claim.listing.createdBy);
  const finders = finderIds.length
    ? await User.find({ _id: { $in: finderIds } })
        .select('name email')
        .lean()
    : [];
  const finderById = new Map(finders.map((finder) => [String(finder._id), finder]));

  return {
    items: claims.map((claim) => ({
      claim,
      listing: claim.listing,
      contact:
        claim.listing && canSeeContacts(claim.listing, claim)
          ? (finderById.get(String(claim.listing.createdBy)) ?? null)
          : null,
    })),
    page,
    limit,
    total,
  };
}

/** Claims to review (FR-38, US-10 AC9): pending claims on the user's listings, newest first. No claim text. */
export async function listClaimsToReview(user, { page, limit }) {
  const filter = { listingOwner: user._id, status: CLAIM_STATUS.PENDING };
  const [claims, total] = await Promise.all([
    Claim.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate({ path: 'listing', select: 'title type status' })
      .lean(),
    Claim.countDocuments(filter),
  ]);
  return { items: claims, page, limit, total };
}

/**
 * One claim (GET /api/claims/:id). The claimant gets the claimant view and the
 * listing creator the creator view; anyone else, admins included, gets 404.
 */
export async function getClaim(claimId, user) {
  assertObjectId(claimId, CLAIM_NOT_FOUND);
  const claim = await Claim.findById(claimId)
    .select(PRIVATE_FIELDS)
    .populate({ path: 'listing', select: 'title type status createdBy' })
    .lean();
  if (!claim) throw AppError.notFound(CLAIM_NOT_FOUND);

  let role = null;
  if (same(claim.claimant, user._id)) role = 'claimant';
  else if (same(claim.listingOwner, user._id)) role = 'owner';
  if (!role) throw AppError.notFound(CLAIM_NOT_FOUND);

  let contact = null;
  if (claim.listing && canSeeContacts(claim.listing, claim)) {
    const otherParty = role === 'claimant' ? claim.listing.createdBy : claim.claimant;
    contact = await User.findById(otherParty).select('name email').lean();
  }
  return { claim, listing: claim.listing, role, contact };
}

/** The signed-in user's own claim on a listing, for the detail page (FR-27). */
export function findMyClaim(listingId, user) {
  return Claim.findOne({ listing: listingId, claimant: user._id }).select('status').lean();
}

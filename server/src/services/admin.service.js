import { Listing, LISTING_STATUS } from '../models/Listing.js';
import { Claim } from '../models/Claim.js';
import { ActivityLog, ACTIVITY_ACTIONS, ACTIVITY_CAUSES } from '../models/ActivityLog.js';
import { recordActivity } from './activity.service.js';
import { cancelPendingClaims } from './claim.service.js';
import { buildBrowseQuery, paginate } from './listing.service.js';
import { withTransaction } from '../db/transaction.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId } from '../utils/objectId.js';

/**
 * Admin moderation (FR-50 to FR-55). Admins see statuses and who is involved,
 * never verification data (A9): every query here selects explicit fields, and
 * the private ones (select: false on the models) are never asked for.
 */

const NOT_FOUND = 'Listing not found';
const ALREADY_REMOVED = 'This listing has already been removed';

/** Public fields plus the moderation fields. No privateDetails. */
const LISTING_FIELDS =
  'type title description category location eventDate status createdBy createdAt updatedAt ' +
  'claimCount pendingClaimCount closedReason closedAt removedReason removedAt';

/** Claim status and timestamps only. No claim text, handover or note (A9). */
const CLAIM_FIELDS = 'status claimant createdAt updatedAt decidedAt';

/** FR-50: every status, the same search and filters as Browse. */
export async function listAllListings(params) {
  const { filter, sort } = buildBrowseQuery(params, { forAdmin: true });
  return paginate(filter, sort, params.page, params.limit);
}

/**
 * FR-55: a listing's public fields and status, its creator's name and email,
 * and each claim's status, timestamps and claimant name and email.
 */
export async function getAdminListing(id) {
  assertObjectId(id, NOT_FOUND);
  const listing = await Listing.findById(id)
    .select(LISTING_FIELDS)
    .populate('createdBy', 'name email')
    .lean();
  if (!listing) throw AppError.notFound(NOT_FOUND);
  const claims = await Claim.find({ listing: listing._id })
    .select(CLAIM_FIELDS)
    .populate('claimant', 'name email')
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  return { listing, claims };
}

/**
 * FR-51: remove a listing, in one transaction:
 *   1. The listing goes from any status except REMOVED to REMOVED, with the
 *      reason and time. A conditional update, so two removals (or a removal and
 *      a creator's action) can't both apply. pendingClaimCount is reset.
 *   2. Its PENDING claims become CANCELLED (cause LISTING_REMOVED). An APPROVED
 *      claim stays APPROVED for the record; contact details stop showing
 *      because the listing is no longer CLAIMED or RECOVERED (R-10).
 *   3. A LISTING_REMOVED entry the creator can see.
 * If any step fails, nothing changes.
 */
export async function removeListing(id, admin, { reason }) {
  assertObjectId(id, NOT_FOUND);
  const current = await Listing.findById(id).select('status').lean();
  if (!current) throw AppError.notFound(NOT_FOUND);
  if (current.status === LISTING_STATUS.REMOVED) throw AppError.conflict(ALREADY_REMOVED);

  return withTransaction(async (session) => {
    const listing = await Listing.findOneAndUpdate(
      { _id: id, status: { $ne: LISTING_STATUS.REMOVED } },
      {
        $set: {
          status: LISTING_STATUS.REMOVED,
          removedReason: reason,
          removedAt: new Date(),
          pendingClaimCount: 0,
        },
      },
      { returnDocument: 'after', runValidators: true, session },
    );
    if (!listing) throw AppError.conflict(ALREADY_REMOVED);

    await cancelPendingClaims(listing, admin._id, session, {
      cause: ACTIVITY_CAUSES.LISTING_REMOVED,
    });
    await recordActivity(
      {
        action: ACTIVITY_ACTIONS.LISTING_REMOVED,
        actor: admin._id,
        listing,
        participants: [listing.createdBy],
      },
      session,
    );
    return listing;
  });
}

/** FR-52: every activity entry, newest first, with the actor's name and role. */
export async function listActivity({ page, limit }) {
  const [items, total] = await Promise.all([
    ActivityLog.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('actor', 'name role')
      .populate('targetUser', 'name')
      .lean(),
    ActivityLog.countDocuments(),
  ]);
  return { items, page, limit, total };
}

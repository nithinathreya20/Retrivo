import { ActivityLog } from '../models/ActivityLog.js';
import { Listing } from '../models/Listing.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId } from '../utils/objectId.js';

async function page(filter, { page, limit }) {
  const [items, total] = await Promise.all([
    ActivityLog.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ActivityLog.countDocuments(filter),
  ]);
  return { items, page, limit, total };
}

/** FR-41: entries the user performed or took part in, newest first. */
export function listMyActivity(user, paging) {
  return page({ $or: [{ actor: user._id }, { participants: user._id }] }, paging);
}

/** FR-43: a listing's timeline, for its creator only; anyone else gets 404 (NFR-S5). */
export async function listListingActivity(listingId, user, paging) {
  assertObjectId(listingId, 'Listing not found');
  if (!(await Listing.exists({ _id: listingId, createdBy: user._id }))) {
    throw AppError.notFound('Listing not found');
  }
  return page({ listing: listingId }, paging);
}

/**
 * Records one activity entry. Pass the transaction's session so the entry is
 * written together with the change it describes (FR-40). An entry is about a
 * `listing` (only its public title and type are copied) or, for admin actions
 * on accounts, a `targetUser`. Callers pass ids, never claim text.
 */
export async function recordActivity(
  { action, actor, listing, claim, targetUser, participants, changedFields, cause },
  session,
) {
  if (!listing && !targetUser) throw new Error('An activity entry needs a listing or a targetUser');
  const [entry] = await ActivityLog.create(
    [
      {
        action,
        actor,
        ...(listing && { listing: listing._id }),
        ...(claim && { claim: claim._id ?? claim }),
        ...(targetUser && { targetUser: targetUser._id ?? targetUser }),
        participants,
        metadata: {
          ...(listing && { listingTitle: listing.title, listingType: listing.type }),
          ...(changedFields && { changedFields }),
          ...(cause && { cause }),
        },
      },
    ],
    { session },
  );
  return entry;
}

/** Many entries in one insert, inside the same transaction (e.g. automatic rejections). */
export async function recordActivities(entries, session) {
  if (entries.length === 0) return [];
  return ActivityLog.insertMany(
    entries.map(({ action, actor, listing, claim, participants, cause }) => ({
      action,
      actor,
      listing: listing._id,
      claim: claim._id ?? claim,
      participants,
      metadata: {
        listingTitle: listing.title,
        listingType: listing.type,
        ...(cause && { cause }),
      },
    })),
    { session },
  );
}

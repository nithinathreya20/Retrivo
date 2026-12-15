import { ActivityLog } from '../models/ActivityLog.js';

/**
 * Records one activity entry. Pass the transaction's session so the entry is
 * written together with the change it describes (FR-40). Only the listing's
 * public title and type are copied; callers pass ids, never claim text.
 */
export async function recordActivity(
  { action, actor, listing, claim, participants, changedFields, cause },
  session,
) {
  const [entry] = await ActivityLog.create(
    [
      {
        action,
        actor,
        listing: listing._id,
        ...(claim && { claim: claim._id ?? claim }),
        participants,
        metadata: {
          listingTitle: listing.title,
          listingType: listing.type,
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

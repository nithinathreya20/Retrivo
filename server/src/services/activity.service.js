import { ActivityLog } from '../models/ActivityLog.js';

/**
 * Records one activity entry. Pass the transaction's session so the entry is
 * written together with the change it describes (FR-40).
 */
export async function recordActivity(
  { action, actor, listing, participants, changedFields },
  session,
) {
  const [entry] = await ActivityLog.create(
    [
      {
        action,
        actor,
        listing: listing._id,
        participants,
        metadata: {
          listingTitle: listing.title,
          listingType: listing.type,
          ...(changedFields && { changedFields }),
        },
      },
    ],
    { session },
  );
  return entry;
}

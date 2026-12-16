/**
 * Edited-field names as words. The entry only records that the private details
 * were edited, never what they say, but even the internal field name stays out
 * of responses, so no private field name appears anywhere in them.
 */
const FIELD_LABEL = {
  title: 'title',
  description: 'description',
  category: 'category',
  location: 'location',
  eventDate: 'date',
  privateDetails: 'private details',
};

export const toFieldLabels = (fields) =>
  fields?.map((field) => FIELD_LABEL[field] ?? 'other') ?? null;

/**
 * A user's view of an activity entry (FR-41 to FR-43). An allowlist with no
 * other person in it: no actor, participant, claim or target-user id, name or
 * email, so a finder can't learn who claimed before approval (A4). `isMine`
 * says whether the viewer did it. Entries never store private text (FR-42).
 */
export function toActivityEntry(entry, viewer) {
  return {
    id: String(entry._id),
    action: entry.action,
    createdAt: entry.createdAt,
    listing: entry.listing
      ? {
          id: String(entry.listing),
          title: entry.metadata?.listingTitle ?? null,
          type: entry.metadata?.listingType ?? null,
        }
      : null,
    cause: entry.metadata?.cause ?? null,
    changedFields: toFieldLabels(entry.metadata?.changedFields),
    isMine: String(entry.actor) === String(viewer._id),
  };
}

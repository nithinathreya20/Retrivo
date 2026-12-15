import mongoose from 'mongoose';

/** Domain events recorded so far (A15, FR-40). Claim and admin events arrive in later phases. */
export const ACTIVITY_ACTIONS = Object.freeze({
  LISTING_CREATED: 'LISTING_CREATED',
  LISTING_UPDATED: 'LISTING_UPDATED',
  LISTING_CLOSED: 'LISTING_CLOSED',
  LISTING_RECOVERED: 'LISTING_RECOVERED',
});

/**
 * Append-only. Entries hold only safe summaries (FR-42): the listing's public
 * title and type, and the *names* of edited fields, never their values.
 */
const activityLogSchema = new mongoose.Schema(
  {
    action: { type: String, enum: Object.values(ACTIVITY_ACTIONS), required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing' },
    // Users allowed to see this entry in their feed (FR-41).
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    metadata: {
      listingTitle: { type: String, maxlength: 100 },
      listingType: { type: String },
      // Names of edited fields (LISTING_UPDATED only); absent on other events.
      changedFields: { type: [String], default: undefined },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activityLogSchema.index({ participants: 1, createdAt: -1 }); // NFR-D3

export const ActivityLog =
  mongoose.models.ActivityLog ?? mongoose.model('ActivityLog', activityLogSchema);

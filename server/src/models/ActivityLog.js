import mongoose from 'mongoose';

/** Domain events (A15, FR-40). The last three are admin moderation actions. */
export const ACTIVITY_ACTIONS = Object.freeze({
  LISTING_CREATED: 'LISTING_CREATED',
  LISTING_UPDATED: 'LISTING_UPDATED',
  LISTING_CLOSED: 'LISTING_CLOSED',
  LISTING_RECOVERED: 'LISTING_RECOVERED',
  CLAIM_SUBMITTED: 'CLAIM_SUBMITTED',
  CLAIM_APPROVED: 'CLAIM_APPROVED',
  CLAIM_REJECTED: 'CLAIM_REJECTED',
  CLAIM_WITHDRAWN: 'CLAIM_WITHDRAWN',
  CLAIM_CANCELLED: 'CLAIM_CANCELLED',
  LISTING_REMOVED: 'LISTING_REMOVED',
  USER_SUSPENDED: 'USER_SUSPENDED',
  USER_REINSTATED: 'USER_REINSTATED',
});

/** Why the system (not a person deciding on that claim) changed it. */
export const ACTIVITY_CAUSES = Object.freeze({
  ANOTHER_CLAIM_APPROVED: 'ANOTHER_CLAIM_APPROVED',
  LISTING_CLOSED: 'LISTING_CLOSED',
  LISTING_REMOVED: 'LISTING_REMOVED',
});

/**
 * Append-only. Entries hold only safe summaries (FR-42): the listing's public
 * title and type, the *names* of edited fields, and a fixed cause code. Never
 * private details, claim text, handover instructions or notes.
 */
const activityLogSchema = new mongoose.Schema(
  {
    action: { type: String, enum: Object.values(ACTIVITY_ACTIONS), required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing' },
    claim: { type: mongoose.Schema.Types.ObjectId, ref: 'Claim' },
    // The account an admin acted on (USER_SUSPENDED, USER_REINSTATED). Entries
    // are about either a listing or a user.
    targetUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    // Users allowed to see this entry in their feed (FR-41).
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    metadata: {
      listingTitle: { type: String, maxlength: 100 },
      listingType: { type: String },
      // Names of edited fields (LISTING_UPDATED only); absent on other events.
      changedFields: { type: [String], default: undefined },
      // Set on automatic rejections and cancellations.
      cause: { type: String, enum: Object.values(ACTIVITY_CAUSES) },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

activityLogSchema.index({ participants: 1, createdAt: -1 }); // NFR-D3: "My activity"
activityLogSchema.index({ createdAt: -1 }); // The admin's platform-wide feed (FR-52)
activityLogSchema.index({ actor: 1, createdAt: -1 }); // "My activity": entries I performed (FR-41)
activityLogSchema.index({ listing: 1, createdAt: -1 }); // A listing's timeline (FR-43)

// The app only ever inserts entries. Any update or delete through Mongoose is
// refused, so a future endpoint or bug can't rewrite history by accident.
// (Someone with direct database access can still change it; see KNOWN_LIMITATIONS.md.)
const WRITE_QUERIES = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
];
activityLogSchema.pre(WRITE_QUERIES, function refuseChange() {
  throw new Error('Activity entries are append-only');
});
activityLogSchema.pre(['save'], function refuseResave() {
  if (!this.isNew) throw new Error('Activity entries are append-only');
});
activityLogSchema.pre('deleteOne', { document: true, query: false }, function refuseDelete() {
  throw new Error('Activity entries are append-only');
});

export const ActivityLog =
  mongoose.models.ActivityLog ?? mongoose.model('ActivityLog', activityLogSchema);

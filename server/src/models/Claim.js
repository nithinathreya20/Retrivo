import mongoose from 'mongoose';

/** Lifecycle in PRD §6. Every status other than PENDING is final. */
export const CLAIM_STATUS = Object.freeze({
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
  CANCELLED: 'CANCELLED',
});

/** A listing accepts at most this many PENDING claims at once (R-5). */
export const MAX_PENDING_CLAIMS = 10;

/** Shown to claimants whose pending claim lost to another approval (A7). */
export const ANOTHER_CLAIM_APPROVED_NOTE = 'Another claim was approved';

const claimSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true },
    // Copied from the listing's creator when the claim is made, so "Claims to
    // review" (FR-38) and the reviewer check need no join. A listing's creator
    // never changes.
    listingOwner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    claimant: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    // PRIVATE (FR-39). Visible only to the claimant and the listing creator.
    // Never loaded unless a claim-scoped service asks for them, and only the
    // claimant/creator serializers include them (A9: never admins).
    identifyingDetails: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
      select: false,
    },
    additionalInfo: { type: String, trim: true, maxlength: 500, select: false },
    // Written by the creator on approval; shown to the approved claimant only
    // while the listing is CLAIMED or RECOVERED (FR-37, R-10).
    handoverInstructions: { type: String, trim: true, maxlength: 500, select: false },
    // Written on rejection; shown to the claimant (FR-35).
    rejectionNote: { type: String, trim: true, maxlength: 500, select: false },

    status: {
      type: String,
      enum: Object.values(CLAIM_STATUS),
      default: CLAIM_STATUS.PENDING,
      required: true,
    },
    // Who made the final decision: the creator (approve, reject, and the
    // automatic rejections and cancellations their action caused) or the
    // claimant (withdraw). Set by the server only.
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date },
  },
  { timestamps: true },
);

// A8, NFR-D2: one claim per user per listing, ever (a withdrawn or rejected
// claim can't be resubmitted). Its `listing` prefix also serves "all claims on
// this listing" for the review panel.
claimSchema.index({ listing: 1, claimant: 1 }, { unique: true });
// NFR-D3: the pending claims of one listing (approve rejects them, close cancels them).
claimSchema.index({ listing: 1, status: 1 });
// My claims (FR-32), newest first.
claimSchema.index({ claimant: 1, createdAt: -1, _id: -1 });
// Claims to review (FR-38): one creator's pending claims, newest first.
claimSchema.index({ listingOwner: 1, status: 1, createdAt: -1, _id: -1 });

export const Claim = mongoose.models.Claim ?? mongoose.model('Claim', claimSchema);

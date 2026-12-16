import mongoose from 'mongoose';
import { CATEGORIES } from '../config/referenceData.js';

export const LISTING_TYPES = Object.freeze({ LOST: 'LOST', FOUND: 'FOUND' });

/** Lifecycle in PRD §6. Transitions are enforced by conditional updates in the service. */
export const LISTING_STATUS = Object.freeze({
  OPEN: 'OPEN',
  CLAIMED: 'CLAIMED',
  RECOVERED: 'RECOVERED',
  CLOSED: 'CLOSED',
  REMOVED: 'REMOVED',
});

const listingSchema = new mongoose.Schema(
  {
    type: { type: String, enum: Object.values(LISTING_TYPES), required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    category: { type: String, enum: CATEGORIES, required: true },
    // Free text (A19). Optional suggestions live in config/referenceData.js.
    location: { type: String, required: true, trim: true, maxlength: 120 },
    // Calendar date of the loss or find, stored as UTC midnight (A18).
    eventDate: { type: Date, required: true },

    // PRIVATE (FR-11, FR-12, NFR-P1). FOUND listings only. Never loaded unless a
    // creator-scoped service asks for it with .select('+privateDetails'), and no
    // public serializer has the field in its allowlist.
    privateDetails: { type: String, trim: true, maxlength: 1000, select: false },

    status: {
      type: String,
      enum: Object.values(LISTING_STATUS),
      default: LISTING_STATUS.OPEN,
      required: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Copied from the creator's account status so Browse can hide suspended
    // users' listings without a join (R-11). The admin suspend/reinstate transactions keep it in sync.
    creatorSuspended: { type: Boolean, default: false, required: true },
    // Claim counters, changed only inside the claim transactions (FOUND only).
    // They live on the listing so each rule is one conditional update on this
    // document: two requests that both write it can't both commit (NFR-D1).
    // - claimCount: claims of any status ever made. Editing needs it to be 0 (R-4).
    // - pendingClaimCount: claims still PENDING. Capped at MAX_PENDING_CLAIMS
    //   (R-5), shown on My listings (FR-17), reset to 0 on approve and close.
    claimCount: { type: Number, default: 0, min: 0 },
    pendingClaimCount: { type: Number, default: 0, min: 0 },
    claimedAt: { type: Date },
    closedReason: { type: String, trim: true, maxlength: 500 },
    closedAt: { type: Date },
    recoveredAt: { type: Date },
    removedReason: { type: String, trim: true, maxlength: 500 },
    removedAt: { type: Date },
  },
  { timestamps: true },
);

// NFR-D3: Browse indexes, chosen from measurements (docs/ARCHITECTURE.md §4.2,
// reproduce with `npm run db:explain -w server`). Browse always filters on an
// exact status and sorts by createdAt then _id. Each index puts the equality
// fields first and the sort fields next, so MongoDB reads entries already in
// page order and stops after one page instead of sorting in memory.
// creatorSuspended comes last in each status index: the default Open filter
// also checks it (R-11), and having it in the key lets MongoDB answer that
// condition from the index alone. Without it the Browse total count had to
// fetch every open listing (Code0 SD-2).
// Every Browse query without a type or category filter (also oldest-first,
// which reads this index backwards):
listingSchema.index({ status: 1, createdAt: -1, _id: -1, creatorSuspended: 1 });
// The Lost/Found filter:
listingSchema.index({ status: 1, type: 1, createdAt: -1, _id: -1, creatorSuspended: 1 });
// The category filter (also used when type and category are both set):
listingSchema.index({ status: 1, category: 1, createdAt: -1, _id: -1, creatorSuspended: 1 });
// No index on location or title/description: their search is an unanchored,
// case-insensitive regex (A13), which can't use index bounds.
// My listings: _id is part of the sort, so it must be in the index too, or
// MongoDB sorts in memory (Code0 SD-3).
listingSchema.index({ createdBy: 1, createdAt: -1, _id: -1 });

export const Listing = mongoose.models.Listing ?? mongoose.model('Listing', listingSchema);

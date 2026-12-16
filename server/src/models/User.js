import mongoose from 'mongoose';

export const ROLES = Object.freeze({ USER: 'USER', ADMIN: 'ADMIN' });
export const USER_STATUS = Object.freeze({ ACTIVE: 'ACTIVE', SUSPENDED: 'SUSPENDED' });

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    // Stored normalized (trimmed, lowercase) so the unique index is case-insensitive.
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    // Never loaded unless a query asks for it with .select('+passwordHash') (NFR-S1).
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: Object.values(ROLES), default: ROLES.USER, required: true },
    // FR-09. Suspend/reinstate endpoints arrive with the admin phase (R-18).
    status: {
      type: String,
      enum: Object.values(USER_STATUS),
      default: USER_STATUS.ACTIVE,
      required: true,
    },
    suspendedReason: { type: String, trim: true, maxlength: 500 },
    // When the user last opened each page that shows a header badge. Anything
    // newer counts as unseen. Missing means "never": the account's createdAt.
    seenAt: { reviews: Date, claims: Date, activity: Date, admin: Date },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true });

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);

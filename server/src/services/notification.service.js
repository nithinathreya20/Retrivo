import { ACTIVITY_ACTIONS, ActivityLog } from '../models/ActivityLog.js';
import { Claim, CLAIM_STATUS } from '../models/Claim.js';
import { ROLES, User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

/**
 * Header badge counts: things other people did since the user last opened the
 * matching page. A user's own actions never count, and each event raises one
 * badge only.
 */

// Already counted by "reviews" (new claims) or "claims" (decisions on my claims).
const COUNTED_ELSEWHERE = [
  ACTIVITY_ACTIONS.CLAIM_SUBMITTED,
  ACTIVITY_ACTIONS.CLAIM_APPROVED,
  ACTIVITY_ACTIONS.CLAIM_REJECTED,
  ACTIVITY_ACTIONS.CLAIM_CANCELLED,
];

const SECTIONS = {
  [ROLES.USER]: {
    // New claims on my listings still waiting for my decision.
    reviews: (user, since) =>
      Claim.countDocuments({
        listingOwner: user._id,
        status: CLAIM_STATUS.PENDING,
        createdAt: { $gt: since },
      }),
    // My claims that someone else decided (approved, rejected, cancelled).
    claims: (user, since) =>
      Claim.countDocuments({
        claimant: user._id,
        decidedBy: { $ne: user._id },
        decidedAt: { $gt: since },
      }),
    activity: (user, since) =>
      ActivityLog.countDocuments({
        participants: user._id,
        actor: { $ne: user._id },
        action: { $nin: COUNTED_ELSEWHERE },
        createdAt: { $gt: since },
      }),
  },
  [ROLES.ADMIN]: {
    // The platform-wide feed (FR-52), minus this admin's own actions.
    admin: (user, since) =>
      ActivityLog.countDocuments({ actor: { $ne: user._id }, createdAt: { $gt: since } }),
  },
};

export async function getNotificationCounts(user) {
  const sections = Object.entries(SECTIONS[user.role] ?? {});
  // A section never checked before starts now, so items from before the user
  // first saw the badges (e.g. already-opened claims) never count as new.
  const now = new Date();
  const unset = sections.filter(([name]) => !user.seenAt?.[name]).map(([name]) => name);
  if (unset.length > 0) {
    await User.updateOne(
      { _id: user._id },
      { $max: Object.fromEntries(unset.map((name) => [`seenAt.${name}`, now])) },
    );
  }
  const counts = await Promise.all(
    sections.map(([name, count]) => count(user, user.seenAt?.[name] ?? now)),
  );
  return Object.fromEntries(sections.map(([name], i) => [name, counts[i]]));
}

export async function markSeen(user, section) {
  if (!Object.hasOwn(SECTIONS[user.role] ?? {}, section)) throw AppError.notFound();
  // $max so a slow, older request can't move the mark backwards.
  await User.updateOne({ _id: user._id }, { $max: { [`seenAt.${section}`]: new Date() } });
}

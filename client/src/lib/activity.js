import { CAUSE_LABEL } from './admin.js';

/**
 * One line per activity entry, from the viewer's side (US-14). The server sends
 * only the action, the listing, `isMine` and a cause: no other person's name,
 * so the text says "a claim", never who made it (A4).
 */
export function describeActivity({ action, isMine, listing, cause, changedFields }) {
  const title = listing?.title ? `'${listing.title}'` : 'a listing';
  const because = cause ? ` because ${CAUSE_LABEL[cause] ?? cause}` : '';
  switch (action) {
    case 'LISTING_CREATED':
      return `You reported ${title}`;
    case 'LISTING_UPDATED':
      return `You edited ${title}${changedFields?.length ? ` (${changedFields.join(', ')})` : ''}`;
    case 'LISTING_CLOSED':
      return `You closed ${title}`;
    case 'LISTING_RECOVERED':
      return `You marked ${title} as recovered`;
    case 'LISTING_REMOVED':
      return isMine ? `You removed ${title}` : `Your listing ${title} was removed by a moderator`;
    case 'CLAIM_SUBMITTED':
      return isMine ? `You claimed ${title}` : `A claim was submitted on your listing ${title}`;
    case 'CLAIM_APPROVED':
      return isMine ? `You approved a claim on ${title}` : `Your claim on ${title} was approved`;
    case 'CLAIM_REJECTED':
      return isMine
        ? `You rejected a claim on ${title}${because}`
        : `Your claim on ${title} was rejected${because}`;
    case 'CLAIM_WITHDRAWN':
      return isMine
        ? `You withdrew your claim on ${title}`
        : `A claim on your listing ${title} was withdrawn`;
    case 'CLAIM_CANCELLED':
      // Seen by both the creator and the claimant, so neutral wording.
      return `A claim on ${title} was cancelled${because}`;
    case 'USER_SUSPENDED':
      return 'Your account was suspended';
    case 'USER_REINSTATED':
      return 'Your account was reinstated';
    default:
      return action;
  }
}

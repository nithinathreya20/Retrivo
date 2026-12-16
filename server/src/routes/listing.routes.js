import { Router } from 'express';
import { listingController as controller } from '../controllers/listing.controller.js';
import { claimController } from '../controllers/claim.controller.js';
import { activityController } from '../controllers/activity.controller.js';
import { requireRole } from '../middleware/auth.js';
import {
  CLAIM_CREATE_RATE_LIMIT,
  createRateLimiter,
  LISTING_CREATE_RATE_LIMIT,
} from '../middleware/rateLimit.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { ROLES } from '../models/User.js';
import {
  browseQuerySchema,
  closeListingSchema,
  createListingSchema,
  mineQuerySchema,
  updateListingSchema,
} from '../validators/listing.schemas.js';
import { submitClaimSchema } from '../validators/claim.schemas.js';

/**
 * Every listing route needs a session (A3: no anonymous browsing). Ownership is
 * checked in the service; someone else's listing answers 404 (NFR-S5).
 * There is no DELETE: listings are closed, never hard-deleted (NFR-D5).
 */
export function createListingRouter({ requireAuth, claimRateLimit = CLAIM_CREATE_RATE_LIMIT }) {
  const router = Router();
  router.use(requireAuth);
  // One counter store per router, so each app instance (and test) is independent.
  const createLimiter = createRateLimiter({
    ...LISTING_CREATE_RATE_LIMIT,
    keyGenerator: (req) => `user:${req.user.id}`,
    message: 'You have created too many listings recently. Please try again later.',
  });
  const claimMessage = 'You have submitted too many claims recently. Please try again later.';
  const claimUserLimiter = createRateLimiter({
    ...claimRateLimit.perUser,
    keyGenerator: (req) => `user:${req.user.id}`,
    message: claimMessage,
  });
  const claimIpLimiter = createRateLimiter({ ...claimRateLimit.perIp, message: claimMessage });

  router.get('/', validateQuery(browseQuerySchema), controller.browse);
  // Admins moderate and never report items (R-2).
  router.post(
    '/',
    requireRole(ROLES.USER),
    createLimiter,
    validateBody(createListingSchema),
    controller.create,
  );
  // Before /:id so "mine" isn't read as an id.
  router.get('/mine', validateQuery(mineQuerySchema), controller.mine);
  router.get('/:id', controller.detail);
  router.get('/:id/private', controller.privateDetails);
  router.patch('/:id', validateBody(updateListingSchema), controller.update);
  router.post('/:id/close', validateBody(closeListingSchema), controller.close);
  router.post('/:id/recover', controller.recover);
  // The creator's timeline (FR-43); anyone else gets 404.
  router.get('/:id/activity', validateQuery(mineQuerySchema), activityController.forListing);

  // Claims on a listing. Only the creator sees them (with the private details,
  // FR-34); only USERs submit them (admins: 403, R-2).
  router.get('/:id/claims', claimController.listForListing);
  router.post(
    '/:id/claims',
    requireRole(ROLES.USER),
    claimUserLimiter,
    claimIpLimiter,
    validateBody(submitClaimSchema),
    claimController.submit,
  );

  return router;
}

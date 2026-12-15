import { Router } from 'express';
import { listingController as controller } from '../controllers/listing.controller.js';
import { requireRole } from '../middleware/auth.js';
import { createRateLimiter, LISTING_CREATE_RATE_LIMIT } from '../middleware/rateLimit.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { ROLES } from '../models/User.js';
import {
  browseQuerySchema,
  closeListingSchema,
  createListingSchema,
  mineQuerySchema,
  updateListingSchema,
} from '../validators/listing.schemas.js';

/**
 * Every listing route needs a session (A3: no anonymous browsing). Ownership is
 * checked in the service; someone else's listing answers 404 (NFR-S5).
 * There is no DELETE: listings are closed, never hard-deleted (NFR-D5).
 */
export function createListingRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  // One counter store per router, so each app instance (and test) is independent.
  const createLimiter = createRateLimiter({
    ...LISTING_CREATE_RATE_LIMIT,
    keyGenerator: (req) => `user:${req.user.id}`,
    message: 'You have created too many listings recently. Please try again later.',
  });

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

  return router;
}

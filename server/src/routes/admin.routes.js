import { Router } from 'express';
import { adminController as controller } from '../controllers/admin.controller.js';
import { requireRole } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { ROLES } from '../models/User.js';
import {
  adminListingsQuerySchema,
  adminUsersQuerySchema,
  mineQuerySchema,
  removeListingSchema,
} from '../validators/listing.schemas.js';

/**
 * Admin moderation (FR-50 to FR-57). The whole router needs a session (401
 * without one) and the ADMIN role (403 for everyone else, FR-53).
 */
export function createAdminRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth, requireRole(ROLES.ADMIN));

  router.get('/overview', controller.overview); // FR-54
  router.get('/listings', validateQuery(adminListingsQuerySchema), controller.listings);
  router.get('/listings/:id', controller.listing);
  router.post('/listings/:id/remove', validateBody(removeListingSchema), controller.remove);
  // Paging only (page, limit), the same rules as My listings.
  router.get('/activity', validateQuery(mineQuerySchema), controller.activity);

  // FR-56, FR-57. Suspension takes the same required reason (3-500 characters) as removal.
  router.get('/users', validateQuery(adminUsersQuerySchema), controller.users);
  router.post('/users/:id/suspend', validateBody(removeListingSchema), controller.suspend);
  router.post('/users/:id/reinstate', controller.reinstate);

  return router;
}

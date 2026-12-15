import { Router } from 'express';
import { claimController as controller } from '../controllers/claim.controller.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { mineQuerySchema } from '../validators/listing.schemas.js';
import { approveClaimSchema, rejectClaimSchema } from '../validators/claim.schemas.js';

/**
 * /api/claims. Every route needs a session. Who may read or decide is checked
 * in the service: the claimant and the listing creator see a claim, only the
 * creator decides, and anyone else (admins included) gets 404 (NFR-S5, A9).
 * Submitting and the review panel are under /api/listings/:id/claims.
 */
export function createClaimRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);

  // Before /:id so these names aren't read as ids.
  router.get('/mine', validateQuery(mineQuerySchema), controller.mine);
  router.get('/to-review', validateQuery(mineQuerySchema), controller.toReview);
  router.get('/:id', controller.detail);
  router.post('/:id/approve', validateBody(approveClaimSchema), controller.approve);
  router.post('/:id/reject', validateBody(rejectClaimSchema), controller.reject);
  router.post('/:id/withdraw', controller.withdraw);

  return router;
}

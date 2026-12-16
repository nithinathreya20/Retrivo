import { Router } from 'express';
import { activityController as controller } from '../controllers/activity.controller.js';
import { validateQuery } from '../middleware/validate.js';
import { mineQuerySchema } from '../validators/listing.schemas.js';

/** "My activity" (FR-41). Any signed-in user sees only their own entries. */
export function createActivityRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.get('/mine', validateQuery(mineQuerySchema), controller.mine);
  return router;
}

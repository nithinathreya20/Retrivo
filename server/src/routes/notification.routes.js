import { Router } from 'express';
import { notificationController as controller } from '../controllers/notification.controller.js';

/**
 * Header badges. Counts only, never the items themselves. The section names a
 * user may read or mark depend on their role; any other name is a 404.
 */
export function createNotificationRouter({ requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.get('/', controller.counts);
  router.post('/:section/seen', controller.seen);
  return router;
}

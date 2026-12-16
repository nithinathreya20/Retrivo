import * as notifications from '../services/notification.service.js';

export const notificationController = {
  async counts(req, res) {
    res.json({ data: await notifications.getNotificationCounts(req.user) });
  },

  async seen(req, res) {
    await notifications.markSeen(req.user, req.params.section);
    res.status(204).end();
  },
};

import * as activity from '../services/activity.service.js';
import { toActivityEntry } from '../serializers/activity.serializer.js';
import { toListingPage } from '../serializers/listing.serializer.js';

export const activityController = {
  async mine(req, res) {
    const page = await activity.listMyActivity(req.user, req.validatedQuery);
    res.json({ data: toListingPage(page, (entry) => toActivityEntry(entry, req.user)) });
  },

  async forListing(req, res) {
    const page = await activity.listListingActivity(req.params.id, req.user, req.validatedQuery);
    res.json({ data: toListingPage(page, (entry) => toActivityEntry(entry, req.user)) });
  },
};

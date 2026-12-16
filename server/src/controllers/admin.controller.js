import * as admin from '../services/admin.service.js';
import {
  toAdminActivity,
  toAdminListingDetail,
  toAdminListingSummary,
} from '../serializers/admin.serializer.js';
import { toListingPage } from '../serializers/listing.serializer.js';

/** HTTP only. The router has already checked that the user is an ADMIN. */
export const adminController = {
  async listings(req, res) {
    const page = await admin.listAllListings(req.validatedQuery);
    res.json({ data: toListingPage(page, toAdminListingSummary) });
  },

  async listing(req, res) {
    res.json({ data: toAdminListingDetail(await admin.getAdminListing(req.params.id)) });
  },

  async remove(req, res) {
    await admin.removeListing(req.params.id, req.user, req.body);
    res.json({ data: toAdminListingDetail(await admin.getAdminListing(req.params.id)) });
  },

  async activity(req, res) {
    const page = await admin.listActivity(req.validatedQuery);
    res.json({ data: toListingPage(page, toAdminActivity) });
  },
};

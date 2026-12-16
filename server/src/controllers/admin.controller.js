import * as admin from '../services/admin.service.js';
import {
  toAdminActivity,
  toAdminListingDetail,
  toAdminListingSummary,
  toAdminUser,
} from '../serializers/admin.serializer.js';
import { toListingPage } from '../serializers/listing.serializer.js';

/** HTTP only. The router has already checked that the user is an ADMIN. */
export const adminController = {
  async overview(req, res) {
    res.json({ data: await admin.getOverview() });
  },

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

  async users(req, res) {
    const page = await admin.listUsers(req.validatedQuery);
    res.json({ data: toListingPage(page, toAdminUser) });
  },

  async suspend(req, res) {
    res.json({
      data: { user: toAdminUser(await admin.suspendUser(req.params.id, req.user, req.body)) },
    });
  },

  async reinstate(req, res) {
    res.json({ data: { user: toAdminUser(await admin.reinstateUser(req.params.id, req.user)) } });
  },
};

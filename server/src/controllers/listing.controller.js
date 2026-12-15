import * as listings from '../services/listing.service.js';
import {
  toListingPage,
  toOwnerListing,
  toPrivateDetails,
  toPublicListing,
} from '../serializers/listing.serializer.js';

/** HTTP only: parsing is done by the validators, rules and queries by the service. */
export const listingController = {
  async create(req, res) {
    const listing = await listings.createListing(req.user, req.body);
    res.status(201).json({ data: { listing: toOwnerListing(listing) } });
  },

  async browse(req, res) {
    const page = await listings.browseListings(req.validatedQuery);
    res.json({ data: toListingPage(page, toPublicListing) });
  },

  async mine(req, res) {
    const page = await listings.listMyListings(req.user, req.validatedQuery);
    res.json({ data: toListingPage(page, toOwnerListing) });
  },

  async detail(req, res) {
    const { listing, isOwner, myClaim } = await listings.getListing(req.params.id, req.user);
    res.json({
      data: {
        listing: isOwner ? toOwnerListing(listing) : toPublicListing(listing),
        // myClaim: the viewer's own claim on this listing, id and status only (FR-27).
        viewer: {
          isOwner,
          myClaim: myClaim ? { id: String(myClaim._id), status: myClaim.status } : null,
        },
      },
    });
  },

  async privateDetails(req, res) {
    const listing = await listings.getPrivateDetails(req.params.id, req.user);
    res.json({ data: toPrivateDetails(listing) });
  },

  async update(req, res) {
    const listing = await listings.updateListing(req.params.id, req.user, req.body);
    res.json({ data: { listing: toOwnerListing(listing) } });
  },

  async close(req, res) {
    const listing = await listings.closeListing(req.params.id, req.user, req.body);
    res.json({ data: { listing: toOwnerListing(listing) } });
  },

  async recover(req, res) {
    const listing = await listings.recoverListing(req.params.id, req.user);
    res.json({ data: { listing: toOwnerListing(listing) } });
  },
};

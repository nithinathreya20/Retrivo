import * as claims from '../services/claim.service.js';
import { toListingPage, toOwnerListing } from '../serializers/listing.serializer.js';
import {
  toClaimantClaim,
  toClaimReview,
  toOwnerClaim,
  toReviewQueueItem,
} from '../serializers/claim.serializer.js';

/** HTTP only: rules, ownership and transactions live in claim.service.js. */
export const claimController = {
  async submit(req, res) {
    const { claim, listing } = await claims.submitClaim(req.params.id, req.user, req.body);
    res.status(201).json({ data: { claim: toClaimantClaim(claim, listing) } });
  },

  async listForListing(req, res) {
    const review = await claims.getListingClaims(req.params.id, req.user);
    res.json({ data: toClaimReview(review) });
  },

  async mine(req, res) {
    const page = await claims.listMyClaims(req.user, req.validatedQuery);
    res.json({
      data: toListingPage(page, ({ claim, listing, contact }) =>
        toClaimantClaim(claim, listing, contact),
      ),
    });
  },

  async toReview(req, res) {
    const page = await claims.listClaimsToReview(req.user, req.validatedQuery);
    res.json({ data: toListingPage(page, toReviewQueueItem) });
  },

  async detail(req, res) {
    const { claim, listing, role, contact } = await claims.getClaim(req.params.id, req.user);
    res.json({
      data: {
        claim:
          role === 'claimant'
            ? toClaimantClaim(claim, listing, contact)
            : toOwnerClaim(claim, contact),
        viewer: { role },
      },
    });
  },

  async approve(req, res) {
    const { claim, listing, claimant } = await claims.approveClaim(
      req.params.id,
      req.user,
      req.body,
    );
    res.json({ data: { claim: toOwnerClaim(claim, claimant), listing: toOwnerListing(listing) } });
  },

  async reject(req, res) {
    const { claim, listing } = await claims.rejectClaim(req.params.id, req.user, req.body);
    res.json({ data: { claim: toOwnerClaim(claim), listing: toOwnerListing(listing) } });
  },

  async withdraw(req, res) {
    const { claim, listing } = await claims.withdrawClaim(req.params.id, req.user);
    res.json({ data: { claim: toClaimantClaim(claim, listing) } });
  },
};

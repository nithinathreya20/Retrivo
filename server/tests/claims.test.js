import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Listing } from '../src/models/Listing.js';
import { Claim } from '../src/models/Claim.js';
import { ActivityLog } from '../src/models/ActivityLog.js';
import { CLAIM_CREATE_RATE_LIMIT } from '../src/middleware/rateLimit.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/authCookie.js';
import { useTestDatabase } from './support/db.js';
import { testConfig } from './helpers.js';

useTestDatabase();

const config = testConfig();
// Every request here comes from one IP, so the shared app gets high claim
// limits; the rate-limit tests build their own app with the real rules.
const app = createApp(config, {
  claimRateLimit: {
    perUser: { ...CLAIM_CREATE_RATE_LIMIT.perUser, limit: 10_000 },
    perIp: { ...CLAIM_CREATE_RATE_LIMIT.perIp, limit: 10_000 },
  },
});

// Private texts. None of them may appear where its reader isn't allowed to see it.
const SECRET = 'Sticker of a cat on the back, lock screen shows a dog';
const CLAIM_TEXT = 'Blue case, crack in the top-left corner, wallpaper is my dog';
const EXTRA_INFO = 'Lost it on Monday after the 10am lecture';
const HANDOVER = 'Collect from the library front desk, Mon-Fri 10-5';
const NOTE = 'The wallpaper you describe does not match';

afterEach(() => {
  vi.restoreAllMocks();
});

function day(daysAgo = 0) {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

const foundBody = (overrides = {}) => ({
  type: 'FOUND',
  title: 'Black phone',
  description: 'Black phone found near the cafeteria',
  category: 'Electronics',
  location: 'Cafeteria',
  eventDate: day(1),
  privateDetails: SECRET,
  ...overrides,
});

let userCount = 0;
async function makeUser({ role = 'USER', status = 'ACTIVE' } = {}) {
  userCount += 1;
  const user = await User.create({
    name: `User ${userCount}`,
    email: `claims${userCount}@example.edu`,
    passwordHash: 'not-a-real-hash',
    role,
    status,
  });
  return { user, cookie: `${AUTH_COOKIE_NAME}=${signAuthToken(user._id, config)}` };
}

function as(cookie, target = app) {
  const wrap = (req) => (cookie ? req.set('Cookie', cookie) : req);
  return {
    get: (url) => wrap(request(target).get(url)),
    post: (url, body) => wrap(request(target).post(url)).send(body),
    patch: (url, body) => wrap(request(target).patch(url)).send(body),
  };
}

async function createListing(cookie, body = foundBody()) {
  const res = await as(cookie).post('/api/listings', body);
  expect(res.status).toBe(201);
  return res.body.data.listing;
}

const claimBody = (overrides = {}) => ({
  identifyingDetails: CLAIM_TEXT,
  additionalInfo: EXTRA_INFO,
  ...overrides,
});

async function submit(cookie, listingId, body = claimBody()) {
  const res = await as(cookie).post(`/api/listings/${listingId}/claims`, body);
  expect(res.status).toBe(201);
  return res.body.data.claim;
}

/** A finder with one FOUND listing and `claimants` users who each claimed it. */
async function scenario(claimants = 2) {
  const finder = await makeUser();
  const listing = await createListing(finder.cookie);
  const people = [];
  for (let i = 0; i < claimants; i += 1) {
    const person = await makeUser();
    const claim = await submit(
      person.cookie,
      listing.id,
      claimBody({ identifyingDetails: `${CLAIM_TEXT} (claimant ${i + 1})` }),
    );
    people.push({ ...person, claim });
  }
  return { finder, listing, claimants: people };
}

const approve = (cookie, claimId, handoverInstructions = HANDOVER) =>
  as(cookie).post(`/api/claims/${claimId}/approve`, { handoverInstructions });
const reject = (cookie, claimId, body = {}) =>
  as(cookie).post(`/api/claims/${claimId}/reject`, body);

async function dbState(listingId) {
  const listing = await Listing.findById(listingId).lean();
  const claims = await Claim.find({ listing: listingId }).sort({ createdAt: 1, _id: 1 }).lean();
  return { listing, statuses: claims.map((claim) => claim.status) };
}

function expectNotInBody(body, ...texts) {
  const json = JSON.stringify(body);
  for (const text of texts) expect(json).not.toContain(text);
}

describe('POST /api/listings/:id/claims (submit, FR-30, US-09)', () => {
  it('creates a PENDING claim for the session user, ignoring status, claimant and listing in the body', async () => {
    const finder = await makeUser();
    const claimant = await makeUser();
    const other = await makeUser();
    const listing = await createListing(finder.cookie);
    const decoy = await createListing(finder.cookie, foundBody({ title: 'Decoy listing' }));

    const res = await as(claimant.cookie).post(
      `/api/listings/${listing.id}/claims`,
      claimBody({
        status: 'APPROVED',
        claimant: String(other.user._id),
        listing: decoy.id,
        handoverInstructions: 'injected',
        decidedBy: String(other.user._id),
      }),
    );

    expect(res.status).toBe(201);
    const { claim } = res.body.data;
    expect(claim).toMatchObject({
      status: 'PENDING',
      identifyingDetails: CLAIM_TEXT,
      additionalInfo: EXTRA_INFO,
      listing: { id: listing.id, title: 'Black phone', type: 'FOUND', status: 'OPEN' },
      handover: null,
    });
    expectNotInBody(res.body, SECRET, 'privateDetails', String(finder.user._id));

    const stored = await Claim.findById(claim.id).select('+handoverInstructions').lean();
    expect(String(stored.claimant)).toBe(String(claimant.user._id));
    expect(String(stored.listing)).toBe(listing.id);
    expect(String(stored.listingOwner)).toBe(String(finder.user._id));
    expect(stored.status).toBe('PENDING');
    expect(stored.handoverInstructions).toBeUndefined();
    expect(stored.decidedBy).toBeUndefined();

    const { listing: updated } = await dbState(listing.id);
    expect(updated).toMatchObject({ claimCount: 1, pendingClaimCount: 1, status: 'OPEN' });
  });

  it('records a CLAIM_SUBMITTED activity entry visible to both parties, without the claim text', async () => {
    const { finder, listing, claimants } = await scenario(1);
    const entry = await ActivityLog.findOne({ action: 'CLAIM_SUBMITTED' }).lean();
    expect(String(entry.actor)).toBe(String(claimants[0].user._id));
    expect(String(entry.listing)).toBe(listing.id);
    expect(String(entry.claim)).toBe(claimants[0].claim.id);
    expect(entry.participants.map(String).sort()).toEqual(
      [String(claimants[0].user._id), String(finder.user._id)].sort(),
    );
    expectNotInBody(entry, CLAIM_TEXT, EXTRA_INFO, SECRET);
  });

  it('answers 401 without a session', async () => {
    const finder = await makeUser();
    const listing = await createListing(finder.cookie);
    const res = await as(null).post(`/api/listings/${listing.id}/claims`, claimBody());
    expect(res.status).toBe(401);
    expect(await Claim.countDocuments()).toBe(0);
  });

  it("refuses the creator's own listing with 403", async () => {
    const finder = await makeUser();
    const listing = await createListing(finder.cookie);
    const res = await as(finder.cookie).post(`/api/listings/${listing.id}/claims`, claimBody());
    expect(res.status).toBe(403);
    expect(await Claim.countDocuments()).toBe(0);
  });

  it('refuses admins with 403: they moderate, not claim (R-2)', async () => {
    const finder = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const listing = await createListing(finder.cookie);
    const res = await as(admin.cookie).post(`/api/listings/${listing.id}/claims`, claimBody());
    expect(res.status).toBe(403);
  });

  it('refuses LOST listings with 409 (A1)', async () => {
    const owner = await makeUser();
    const other = await makeUser();
    const lost = await createListing(owner.cookie, {
      ...foundBody({ type: 'LOST' }),
      privateDetails: undefined,
    });
    const res = await as(other.cookie).post(`/api/listings/${lost.id}/claims`, claimBody());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('refuses a CLAIMED listing with 409 and a CLOSED one with 404', async () => {
    const finder = await makeUser();
    const other = await makeUser();
    const claimed = await createListing(finder.cookie);
    const closed = await createListing(finder.cookie);
    await Listing.updateOne({ _id: claimed.id }, { status: 'CLAIMED' });
    await Listing.updateOne({ _id: closed.id }, { status: 'CLOSED' });

    expect(
      (await as(other.cookie).post(`/api/listings/${claimed.id}/claims`, claimBody())).status,
    ).toBe(409);
    expect(
      (await as(other.cookie).post(`/api/listings/${closed.id}/claims`, claimBody())).status,
    ).toBe(404);
  });

  it('allows one claim per user per listing, even after withdrawing (A8, US-09 AC3)', async () => {
    const { listing, claimants } = await scenario(1);
    const [claimant] = claimants;

    const again = await as(claimant.cookie).post(`/api/listings/${listing.id}/claims`, claimBody());
    expect(again.status).toBe(409);

    await as(claimant.cookie).post(`/api/claims/${claimant.claim.id}/withdraw`);
    const afterWithdraw = await as(claimant.cookie).post(
      `/api/listings/${listing.id}/claims`,
      claimBody(),
    );
    expect(afterWithdraw.status).toBe(409);
    expect(await Claim.countDocuments({ listing: listing.id })).toBe(1);
  });

  it('lets only one of two simultaneous claims by the same user succeed (unique index)', async () => {
    const finder = await makeUser();
    const claimant = await makeUser();
    const listing = await createListing(finder.cookie);

    const results = await Promise.all([
      as(claimant.cookie).post(`/api/listings/${listing.id}/claims`, claimBody()),
      as(claimant.cookie).post(`/api/listings/${listing.id}/claims`, claimBody()),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const { listing: stored } = await dbState(listing.id);
    expect(stored).toMatchObject({ claimCount: 1, pendingClaimCount: 1 });
  });

  it('refuses an 11th pending claim with 409 (R-5), and accepts again once one is decided', async () => {
    const { finder, listing, claimants } = await scenario(10);
    const eleventh = await makeUser();

    const refused = await as(eleventh.cookie).post(
      `/api/listings/${listing.id}/claims`,
      claimBody(),
    );
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toMatch(/too many pending claims/);

    expect((await reject(finder.cookie, claimants[0].claim.id)).status).toBe(200);
    const accepted = await as(eleventh.cookie).post(
      `/api/listings/${listing.id}/claims`,
      claimBody(),
    );
    expect(accepted.status).toBe(201);
  });

  it('never lets simultaneous claims push a listing past 10 pending', async () => {
    const finder = await makeUser();
    const listing = await createListing(finder.cookie);
    const people = [];
    for (let i = 0; i < 13; i += 1) people.push(await makeUser());

    const results = await Promise.all(
      people.map((p) => as(p.cookie).post(`/api/listings/${listing.id}/claims`, claimBody())),
    );
    const created = results.filter((r) => r.status === 201).length;
    expect(created).toBe(10);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    const { listing: stored } = await dbState(listing.id);
    expect(stored.pendingClaimCount).toBe(10);
    expect(await Claim.countDocuments({ listing: listing.id, status: 'PENDING' })).toBe(10);
  });

  it('validates the claim text (FR-30)', async () => {
    const finder = await makeUser();
    const claimant = await makeUser();
    const listing = await createListing(finder.cookie);
    const url = `/api/listings/${listing.id}/claims`;

    const missing = await as(claimant.cookie).post(url, {});
    expect(missing.status).toBe(400);
    expect(missing.body.error.details.fields.identifyingDetails).toBe(
      'Identifying details is required',
    );

    const short = await as(claimant.cookie).post(url, { identifyingDetails: 'black phone' });
    expect(short.body.error.details.fields.identifyingDetails).toMatch(/at least 20/);

    const long = await as(claimant.cookie).post(
      url,
      claimBody({ identifyingDetails: 'x'.repeat(1001), additionalInfo: 'y'.repeat(501) }),
    );
    expect(long.body.error.details.fields).toEqual({
      identifyingDetails: 'Identifying details must be at most 1000 characters',
      additionalInfo: 'Additional info must be at most 500 characters',
    });

    const wrongType = await as(claimant.cookie).post(url, {
      identifyingDetails: { $gt: '' },
    });
    expect(wrongType.status).toBe(400);
    expect(await Claim.countDocuments()).toBe(0);
  });

  it('answers 404 for a malformed or unknown listing id', async () => {
    const claimant = await makeUser();
    expect((await as(claimant.cookie).post('/api/listings/nope/claims', claimBody())).status).toBe(
      404,
    );
    expect(
      (await as(claimant.cookie).post('/api/listings/65a000000000000000000000/claims', claimBody()))
        .status,
    ).toBe(404);
  });
});

describe('rate limit on claims (NFR-S7, R-5)', () => {
  it('defaults to 20 per user and 30 per IP per hour, counting only accepted claims', () => {
    expect(CLAIM_CREATE_RATE_LIMIT.perUser).toMatchObject({ limit: 20, windowMs: 3_600_000 });
    expect(CLAIM_CREATE_RATE_LIMIT.perIp).toMatchObject({ limit: 30, windowMs: 3_600_000 });
    expect(CLAIM_CREATE_RATE_LIMIT.perUser.skipFailedRequests).toBe(true);
    expect(CLAIM_CREATE_RATE_LIMIT.perIp.skipFailedRequests).toBe(true);
  });

  it('limits each user, and every user behind one IP together', async () => {
    const limited = createApp(config, {
      claimRateLimit: {
        perUser: { ...CLAIM_CREATE_RATE_LIMIT.perUser, limit: 2 },
        perIp: { ...CLAIM_CREATE_RATE_LIMIT.perIp, limit: 3 },
      },
    });
    const finder = await makeUser();
    const listings = [];
    for (let i = 0; i < 5; i += 1) listings.push(await createListing(finder.cookie));
    const a = await makeUser();
    const b = await makeUser();
    const claim = (person, listing) =>
      as(person.cookie, limited).post(`/api/listings/${listing.id}/claims`, claimBody());

    // A rejected request doesn't count.
    expect(
      (await as(a.cookie, limited).post(`/api/listings/${listings[0].id}/claims`, {})).status,
    ).toBe(400);
    expect((await claim(a, listings[0])).status).toBe(201);
    expect((await claim(a, listings[1])).status).toBe(201);
    const perUser = await claim(a, listings[2]);
    expect(perUser.status).toBe(429);
    expect(perUser.body.error.code).toBe('RATE_LIMITED');

    // Same IP: b gets the one claim left of the IP's three.
    expect((await claim(b, listings[2])).status).toBe(201);
    expect((await claim(b, listings[3])).status).toBe(429);
  });
});

describe('GET /api/listings/:id/claims (review panel, FR-34, US-10 AC1–AC2)', () => {
  it('gives the creator the private details next to every claim, without claimant identities', async () => {
    const { finder, listing, claimants } = await scenario(2);

    const res = await as(finder.cookie).get(`/api/listings/${listing.id}/claims`);
    expect(res.status).toBe(200);
    expect(res.body.data.privateDetails).toBe(SECRET);
    expect(res.body.data.listing).toEqual({ id: listing.id, status: 'OPEN', type: 'FOUND' });
    expect(res.body.data.claims).toHaveLength(2);
    expect(res.body.data.claims[0]).toMatchObject({
      id: claimants[0].claim.id,
      status: 'PENDING',
      identifyingDetails: `${CLAIM_TEXT} (claimant 1)`,
      additionalInfo: EXTRA_INFO,
      claimant: null,
    });
    // A4/A5: no names, emails or user ids before approval.
    for (const person of claimants) {
      expectNotInBody(res.body, person.user.email, person.user.name, String(person.user._id));
    }
  });

  it('answers 404 to the claimant, other users and admins; 401 without a session', async () => {
    const { listing, claimants } = await scenario(1);
    const other = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const url = `/api/listings/${listing.id}/claims`;

    for (const cookie of [claimants[0].cookie, other.cookie, admin.cookie]) {
      const res = await as(cookie).get(url);
      expect(res.status).toBe(404);
      expectNotInBody(res.body, SECRET, CLAIM_TEXT);
    }
    expect((await as(null).get(url)).status).toBe(401);
  });
});

describe('privacy across endpoints (FR-12, FR-39, NFR-P5)', () => {
  it('public listing endpoints never include private details, claim text or claim counts', async () => {
    const { listing } = await scenario(2);
    const viewer = await makeUser();

    const browse = await as(viewer.cookie).get('/api/listings');
    const detail = await as(viewer.cookie).get(`/api/listings/${listing.id}`);
    for (const res of [browse, detail]) {
      expect(res.status).toBe(200);
      expectNotInBody(res.body, SECRET, CLAIM_TEXT, EXTRA_INFO, 'claimCount', 'pendingClaimCount');
    }
    expect(detail.body.data.viewer).toEqual({ isOwner: false, myClaim: null });
  });

  it("claimant views never include the listing's private details", async () => {
    const { listing, claimants } = await scenario(1);
    const [claimant] = claimants;

    const views = await Promise.all([
      as(claimant.cookie).get('/api/claims/mine'),
      as(claimant.cookie).get(`/api/claims/${claimant.claim.id}`),
      as(claimant.cookie).get(`/api/listings/${listing.id}`),
    ]);
    for (const res of views) {
      expect(res.status).toBe(200);
      expectNotInBody(res.body, SECRET, 'privateDetails');
    }
    // The detail page knows about the viewer's own claim (FR-27).
    expect(views[2].body.data.viewer.myClaim).toEqual({ id: claimant.claim.id, status: 'PENDING' });
    // Their own text is theirs to see.
    expect(views[1].body.data.claim.identifyingDetails).toBe(`${CLAIM_TEXT} (claimant 1)`);
    expect(views[1].body.data.viewer).toEqual({ role: 'claimant' });
  });

  it("a claimant can't read another claimant's claim; unrelated users and admins get 404", async () => {
    const { claimants } = await scenario(2);
    const other = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const url = `/api/claims/${claimants[0].claim.id}`;

    for (const cookie of [claimants[1].cookie, other.cookie, admin.cookie]) {
      const res = await as(cookie).get(url);
      expect(res.status).toBe(404);
      expectNotInBody(res.body, CLAIM_TEXT);
    }
    expect((await as(null).get(url)).status).toBe(401);
    expect((await as(other.cookie).get('/api/claims/not-an-id')).status).toBe(404);
  });

  it('the creator reads one claim through GET /api/claims/:id without the private details', async () => {
    const { finder, claimants } = await scenario(1);
    const res = await as(finder.cookie).get(`/api/claims/${claimants[0].claim.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.viewer).toEqual({ role: 'owner' });
    expect(res.body.data.claim.identifyingDetails).toBe(`${CLAIM_TEXT} (claimant 1)`);
    expectNotInBody(res.body, SECRET);
  });

  it('activity entries never contain private details, claim text, handover instructions or notes', async () => {
    const { finder, listing, claimants } = await scenario(3);
    await reject(finder.cookie, claimants[0].claim.id, { note: NOTE });
    await as(claimants[1].cookie).post(`/api/claims/${claimants[1].claim.id}/withdraw`);
    expect((await approve(finder.cookie, claimants[2].claim.id)).status).toBe(200);
    await as(finder.cookie).post(`/api/listings/${listing.id}/close`, {
      reason: 'Never collected',
    });

    const entries = await ActivityLog.find().lean();
    expect(entries.map((e) => e.action).sort()).toEqual(
      [
        'LISTING_CREATED',
        'CLAIM_SUBMITTED',
        'CLAIM_SUBMITTED',
        'CLAIM_SUBMITTED',
        'CLAIM_REJECTED',
        'CLAIM_WITHDRAWN',
        'CLAIM_APPROVED',
        'LISTING_CLOSED',
      ].sort(),
    );
    expectNotInBody(entries, SECRET, CLAIM_TEXT, EXTRA_INFO, HANDOVER, NOTE);
  });
});

describe('POST /api/claims/:id/approve (FR-36, A7, US-10)', () => {
  it('approves one claim, claims the listing and rejects the other pending claims, all at once', async () => {
    const { finder, listing, claimants } = await scenario(3);

    const res = await approve(finder.cookie, claimants[1].claim.id);
    expect(res.status).toBe(200);
    expect(res.body.data.claim).toMatchObject({
      id: claimants[1].claim.id,
      status: 'APPROVED',
      handoverInstructions: HANDOVER,
      claimant: { name: claimants[1].user.name, email: claimants[1].user.email },
    });
    expect(res.body.data.listing).toMatchObject({ status: 'CLAIMED', pendingClaimCount: 0 });

    const { listing: stored, statuses } = await dbState(listing.id);
    expect(stored.status).toBe('CLAIMED');
    expect(stored.claimedAt).toBeInstanceOf(Date);
    expect(stored.pendingClaimCount).toBe(0);
    expect(statuses).toEqual(['REJECTED', 'APPROVED', 'REJECTED']);

    const auto = await Claim.find({ status: 'REJECTED' }).select('+rejectionNote').lean();
    for (const claim of auto) {
      expect(claim.rejectionNote).toBe('Another claim was approved');
      expect(String(claim.decidedBy)).toBe(String(finder.user._id));
      expect(claim.decidedAt).toBeInstanceOf(Date);
    }

    const approvedEntries = await ActivityLog.find({ action: 'CLAIM_APPROVED' }).lean();
    expect(approvedEntries).toHaveLength(1);
    const rejectedEntries = await ActivityLog.find({ action: 'CLAIM_REJECTED' }).lean();
    expect(rejectedEntries).toHaveLength(2);
    expect(rejectedEntries.every((e) => e.metadata.cause === 'ANOTHER_CLAIM_APPROVED')).toBe(true);
  });

  it('ignores status, decidedBy and claimant in the body', async () => {
    const { finder, claimants } = await scenario(1);
    const other = await makeUser();
    const res = await as(finder.cookie).post(`/api/claims/${claimants[0].claim.id}/approve`, {
      handoverInstructions: HANDOVER,
      status: 'REJECTED',
      decidedBy: String(other.user._id),
      claimant: String(other.user._id),
    });
    expect(res.status).toBe(200);
    const stored = await Claim.findById(claimants[0].claim.id).lean();
    expect(stored.status).toBe('APPROVED');
    expect(String(stored.decidedBy)).toBe(String(finder.user._id));
    expect(String(stored.claimant)).toBe(String(claimants[0].user._id));
  });

  it('requires handover instructions (10–500 characters)', async () => {
    const { finder, listing, claimants } = await scenario(1);
    const res = await approve(finder.cookie, claimants[0].claim.id, 'soon');
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.handoverInstructions).toMatch(/at least 10/);
    expect((await dbState(listing.id)).statuses).toEqual(['PENDING']);
  });

  it('answers 403 to the claimant, 404 to other users and admins, 401 without a session', async () => {
    const { listing, claimants } = await scenario(1);
    const other = await makeUser();
    const admin = await makeUser({ role: 'ADMIN' });
    const id = claimants[0].claim.id;

    expect((await approve(claimants[0].cookie, id)).status).toBe(403);
    expect((await approve(other.cookie, id)).status).toBe(404);
    expect((await approve(admin.cookie, id)).status).toBe(404);
    expect((await approve(null, id)).status).toBe(401);
    expect((await reject(claimants[0].cookie, id)).status).toBe(403);
    expect((await reject(other.cookie, id)).status).toBe(404);
    expect((await reject(admin.cookie, id)).status).toBe(404);

    const { listing: stored, statuses } = await dbState(listing.id);
    expect(stored.status).toBe('OPEN');
    expect(statuses).toEqual(['PENDING']);
  });

  it('answers 409 for a claim that was already decided, and for a competitor after an approval', async () => {
    const { finder, claimants } = await scenario(3);
    expect((await reject(finder.cookie, claimants[0].claim.id)).status).toBe(200);

    // Already rejected: can't be approved or rejected again (US-10 AC6).
    expect((await approve(finder.cookie, claimants[0].claim.id)).status).toBe(409);
    expect((await reject(finder.cookie, claimants[0].claim.id)).status).toBe(409);

    expect((await approve(finder.cookie, claimants[1].claim.id)).status).toBe(200);
    // Approving twice, or approving the competitor afterwards, is refused.
    expect((await approve(finder.cookie, claimants[1].claim.id)).status).toBe(409);
    const competitor = await approve(finder.cookie, claimants[2].claim.id);
    expect(competitor.status).toBe(409);

    expect(await Claim.countDocuments({ status: 'APPROVED' })).toBe(1);
  });

  it('refuses approval once the listing is no longer OPEN, even if a claim is still pending (A7 step 1)', async () => {
    const { finder, listing, claimants } = await scenario(1);
    // Normally impossible (closing cancels pending claims); forced here so the
    // listing condition in the approval transaction is tested on its own.
    await Listing.updateOne({ _id: listing.id }, { status: 'CLOSED' });

    const res = await approve(finder.cookie, claimants[0].claim.id);
    expect(res.status).toBe(409);
    const { listing: stored, statuses } = await dbState(listing.id);
    expect(stored.status).toBe('CLOSED');
    expect(statuses).toEqual(['PENDING']);
  });

  it("refuses to approve a suspended claimant's claim with 409, changing nothing (R-11)", async () => {
    const { finder, listing, claimants } = await scenario(1);
    await User.updateOne({ _id: claimants[0].user._id }, { status: 'SUSPENDED' });

    const res = await approve(finder.cookie, claimants[0].claim.id);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toMatch(/suspended/);
    const { listing: stored, statuses } = await dbState(listing.id);
    expect(stored.status).toBe('OPEN');
    expect(statuses).toEqual(['PENDING']);
    // The finder can still reject it.
    expect((await reject(finder.cookie, claimants[0].claim.id)).status).toBe(200);
  });
});

describe('contact reveal after approval (FR-37, US-11)', () => {
  it('shows the approved claimant the handover and finder contact; nobody else sees contacts', async () => {
    const { finder, listing, claimants } = await scenario(2);
    const [winner, loser] = claimants;
    await approve(finder.cookie, winner.claim.id);

    const mine = await as(winner.cookie).get('/api/claims/mine');
    expect(mine.body.data.items[0]).toMatchObject({
      status: 'APPROVED',
      handover: {
        instructions: HANDOVER,
        finder: { name: finder.user.name, email: finder.user.email },
      },
      listing: { id: listing.id, status: 'CLAIMED', viewable: true },
    });
    const one = await as(winner.cookie).get(`/api/claims/${winner.claim.id}`);
    expect(one.body.data.claim.handover.finder.email).toBe(finder.user.email);

    // The rejected claimant sees the system note and no contacts.
    const loserView = await as(loser.cookie).get('/api/claims/mine');
    expect(loserView.body.data.items[0]).toMatchObject({
      status: 'REJECTED',
      rejectionNote: 'Another claim was approved',
      handover: null,
    });
    expectNotInBody(loserView.body, finder.user.email, HANDOVER, winner.user.email);

    // The finder sees only the approved claimant's contact.
    const review = await as(finder.cookie).get(`/api/listings/${listing.id}/claims`);
    const byId = Object.fromEntries(review.body.data.claims.map((c) => [c.id, c]));
    expect(byId[winner.claim.id].claimant).toEqual({
      name: winner.user.name,
      email: winner.user.email,
    });
    expect(byId[loser.claim.id].claimant).toBeNull();
    expectNotInBody(review.body, loser.user.email);

    // Public views never show either party.
    const stranger = await makeUser();
    const pub = await as(stranger.cookie).get(`/api/listings/${listing.id}`);
    expectNotInBody(pub.body, finder.user.email, winner.user.email, HANDOVER);
  });

  it('keeps contacts visible after recovery and hides them once the listing is closed (R-10)', async () => {
    const { finder, listing, claimants } = await scenario(1);
    const [winner] = claimants;
    await approve(finder.cookie, winner.claim.id);

    await as(finder.cookie).post(`/api/listings/${listing.id}/close`, {
      reason: 'Claimant never collected',
    });
    const res = await as(winner.cookie).get('/api/claims/mine');
    expect(res.body.data.items[0]).toMatchObject({
      status: 'APPROVED',
      handover: null,
      listing: { status: 'CLOSED', viewable: false, title: 'Black phone' },
    });
    expectNotInBody(res.body, finder.user.email, HANDOVER);
    const review = await as(finder.cookie).get(`/api/listings/${listing.id}/claims`);
    expect(review.body.data.claims[0].claimant).toBeNull();
  });

  it('keeps contacts while RECOVERED', async () => {
    const { finder, listing, claimants } = await scenario(1);
    await approve(finder.cookie, claimants[0].claim.id);
    expect((await as(finder.cookie).post(`/api/listings/${listing.id}/recover`)).status).toBe(200);
    const res = await as(claimants[0].cookie).get(`/api/claims/${claimants[0].claim.id}`);
    expect(res.body.data.claim.handover.finder.email).toBe(finder.user.email);
  });
});

describe('POST /api/claims/:id/reject (FR-35)', () => {
  it('rejects with a note the claimant sees; the listing stays OPEN', async () => {
    const { finder, listing, claimants } = await scenario(2);
    const res = await reject(finder.cookie, claimants[0].claim.id, {
      note: NOTE,
      status: 'APPROVED',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.claim).toMatchObject({ status: 'REJECTED', rejectionNote: NOTE });
    expect(res.body.data.listing).toMatchObject({ status: 'OPEN', pendingClaimCount: 1 });

    const { listing: stored, statuses } = await dbState(listing.id);
    expect(stored.status).toBe('OPEN');
    expect(statuses).toEqual(['REJECTED', 'PENDING']);

    const mine = await as(claimants[0].cookie).get('/api/claims/mine');
    expect(mine.body.data.items[0]).toMatchObject({ status: 'REJECTED', rejectionNote: NOTE });
    expect(await ActivityLog.countDocuments({ action: 'CLAIM_REJECTED' })).toBe(1);
  });

  it('rejects without a note and validates a long one', async () => {
    const { finder, claimants } = await scenario(2);
    const long = await reject(finder.cookie, claimants[0].claim.id, { note: 'x'.repeat(501) });
    expect(long.status).toBe(400);
    const res = await reject(finder.cookie, claimants[0].claim.id, { note: '   ' });
    expect(res.status).toBe(200);
    expect(res.body.data.claim.rejectionNote).toBeNull();
  });
});

describe('POST /api/claims/:id/withdraw (FR-33, US-12)', () => {
  it('lets the claimant withdraw a pending claim once; others get 404', async () => {
    const { finder, listing, claimants } = await scenario(2);
    const id = claimants[0].claim.id;

    expect((await as(claimants[1].cookie).post(`/api/claims/${id}/withdraw`)).status).toBe(404);
    expect((await as(finder.cookie).post(`/api/claims/${id}/withdraw`)).status).toBe(404);

    const res = await as(claimants[0].cookie).post(`/api/claims/${id}/withdraw`);
    expect(res.status).toBe(200);
    expect(res.body.data.claim.status).toBe('WITHDRAWN');
    expectNotInBody(res.body, SECRET);

    expect((await as(claimants[0].cookie).post(`/api/claims/${id}/withdraw`)).status).toBe(409);
    const { listing: stored } = await dbState(listing.id);
    expect(stored.pendingClaimCount).toBe(1);
    // The finder can no longer decide on it.
    expect((await approve(finder.cookie, id)).status).toBe(409);
  });
});

describe('claims and the listing lifecycle (R-4, FR-14, FR-17)', () => {
  it('locks editing once any claim exists, even a withdrawn one', async () => {
    const { finder, listing, claimants } = await scenario(1);
    const edit = () =>
      as(finder.cookie).patch(`/api/listings/${listing.id}`, { privateDetails: CLAIM_TEXT });

    const locked = await edit();
    expect(locked.status).toBe(409);
    await as(claimants[0].cookie).post(`/api/claims/${claimants[0].claim.id}/withdraw`);
    expect((await edit()).status).toBe(409);

    const stored = await Listing.findById(listing.id).select('+privateDetails').lean();
    expect(stored.privateDetails).toBe(SECRET);
  });

  it('closing an OPEN listing cancels its pending claims in the same transaction', async () => {
    const { finder, listing, claimants } = await scenario(2);
    await reject(finder.cookie, claimants[0].claim.id);

    const res = await as(finder.cookie).post(`/api/listings/${listing.id}/close`, {});
    expect(res.status).toBe(200);
    const { listing: stored, statuses } = await dbState(listing.id);
    expect(stored).toMatchObject({ status: 'CLOSED', pendingClaimCount: 0 });
    expect(statuses).toEqual(['REJECTED', 'CANCELLED']);

    const cancelled = await ActivityLog.find({ action: 'CLAIM_CANCELLED' }).lean();
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].metadata.cause).toBe('LISTING_CLOSED');
    expect(cancelled[0].participants.map(String)).toContain(String(claimants[1].user._id));

    // The claimant still sees a minimal summary (R-7), but not the listing page.
    const mine = await as(claimants[1].cookie).get('/api/claims/mine');
    expect(mine.body.data.items[0]).toMatchObject({
      status: 'CANCELLED',
      listing: { title: 'Black phone', status: 'CLOSED', viewable: false },
    });
  });

  it('closing a CLAIMED listing keeps the approved claim APPROVED (R-3)', async () => {
    const { finder, listing, claimants } = await scenario(1);
    await approve(finder.cookie, claimants[0].claim.id);
    await as(finder.cookie).post(`/api/listings/${listing.id}/close`, { reason: 'No show' });
    expect((await dbState(listing.id)).statuses).toEqual(['APPROVED']);
  });

  it('shows the creator claim counts on My listings and their own detail page (FR-17, R-6)', async () => {
    const { finder, listing, claimants } = await scenario(3);
    await reject(finder.cookie, claimants[0].claim.id);

    const mine = await as(finder.cookie).get('/api/listings/mine');
    expect(mine.body.data.items[0]).toMatchObject({ claimCount: 3, pendingClaimCount: 2 });
    const detail = await as(finder.cookie).get(`/api/listings/${listing.id}`);
    expect(detail.body.data.listing).toMatchObject({ claimCount: 3, pendingClaimCount: 2 });
    expectNotInBody(mine.body, CLAIM_TEXT, SECRET);
  });
});

describe('GET /api/claims/mine and /api/claims/to-review (FR-32, FR-38)', () => {
  it("lists the user's own claims newest first, with page metadata", async () => {
    const finder = await makeUser();
    const claimant = await makeUser();
    const first = await createListing(finder.cookie, foundBody({ title: 'First item' }));
    const second = await createListing(finder.cookie, foundBody({ title: 'Second item' }));
    await submit(claimant.cookie, first.id);
    await submit(claimant.cookie, second.id);
    const stranger = await makeUser();

    const res = await as(claimant.cookie).get('/api/claims/mine?limit=1');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });
    expect(res.body.data.items[0].listing.title).toBe('Second item');
    expect((await as(stranger.cookie).get('/api/claims/mine')).body.data.total).toBe(0);
    expect((await as(claimant.cookie).get('/api/claims/mine?page=0')).status).toBe(400);
    expect((await as(null).get('/api/claims/mine')).status).toBe(401);
  });

  it("shows a removed listing's title, type and status to its claimant (R-7)", async () => {
    const { listing, claimants } = await scenario(1);
    await Listing.updateOne({ _id: listing.id }, { status: 'REMOVED' });
    const res = await as(claimants[0].cookie).get('/api/claims/mine');
    expect(res.body.data.items[0].listing).toEqual({
      id: listing.id,
      title: 'Black phone',
      type: 'FOUND',
      status: 'REMOVED',
      viewable: false,
    });
  });

  it("lists pending claims across the creator's listings, newest first, without claim text", async () => {
    const finder = await makeUser();
    const a = await createListing(finder.cookie, foundBody({ title: 'Phone A' }));
    const b = await createListing(finder.cookie, foundBody({ title: 'Phone B' }));
    const p1 = await makeUser();
    const p2 = await makeUser();
    const p3 = await makeUser();
    const decided = await submit(p1.cookie, a.id);
    await submit(p2.cookie, a.id);
    await submit(p3.cookie, b.id);
    await reject(finder.cookie, decided.id);

    // Someone else's listing and claims don't appear.
    const otherFinder = await makeUser();
    const otherListing = await createListing(otherFinder.cookie);
    await submit(p1.cookie, otherListing.id);

    const res = await as(finder.cookie).get('/api/claims/to-review');
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.items.map((item) => item.listing.title)).toEqual(['Phone B', 'Phone A']);
    expect(res.body.data.items[0]).toEqual({
      id: expect.any(String),
      status: 'PENDING',
      createdAt: expect.any(String),
      listing: { id: b.id, title: 'Phone B', type: 'FOUND', status: 'OPEN', viewable: true },
    });
    expectNotInBody(res.body, CLAIM_TEXT, EXTRA_INFO, SECRET, p2.user.email);
  });
});

describe('concurrency (A7, NFR-D1, US-10 AC5)', () => {
  it('approves at most one of two simultaneous approvals for different claims (5 rounds)', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { finder, listing, claimants } = await scenario(2);

      const results = await Promise.all([
        approve(finder.cookie, claimants[0].claim.id),
        approve(finder.cookie, claimants[1].claim.id),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);

      const { listing: stored, statuses } = await dbState(listing.id);
      expect(stored.status).toBe('CLAIMED');
      expect(stored.pendingClaimCount).toBe(0);
      expect(statuses.filter((s) => s === 'APPROVED')).toHaveLength(1);
      expect(statuses.filter((s) => s === 'PENDING')).toHaveLength(0);
      expect(
        await ActivityLog.countDocuments({ action: 'CLAIM_APPROVED', listing: listing.id }),
      ).toBe(1);
    }
  });

  it('never leaves a half-applied state when approve and close race', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { finder, listing, claimants } = await scenario(2);
      const results = await Promise.all([
        approve(finder.cookie, claimants[0].claim.id),
        as(finder.cookie).post(`/api/listings/${listing.id}/close`, {}),
      ]);
      const [approval, close] = results.map((r) => r.status);

      const { listing: stored, statuses } = await dbState(listing.id);
      if (approval === 200) {
        // Approved first; then the close either saw CLAIMED without a reason (400) or lost (409).
        expect([400, 409]).toContain(close);
        expect(stored.status).toBe('CLAIMED');
        expect(statuses).toEqual(['APPROVED', 'REJECTED']);
      } else {
        expect(approval).toBe(409);
        expect(close).toBe(200);
        expect(stored.status).toBe('CLOSED');
        expect(statuses).toEqual(['CANCELLED', 'CANCELLED']);
      }
    }
  });

  it('lets only one of a simultaneous approve and reject of the same claim succeed', async () => {
    const { finder, listing, claimants } = await scenario(1);
    const results = await Promise.all([
      approve(finder.cookie, claimants[0].claim.id),
      reject(finder.cookie, claimants[0].claim.id, { note: NOTE }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const { listing: stored, statuses } = await dbState(listing.id);
    expect(statuses).toHaveLength(1);
    expect(stored.status).toBe(statuses[0] === 'APPROVED' ? 'CLAIMED' : 'OPEN');
  });
});

// The three races Code0 probed in its claims review (Activity 6), kept as
// regression tests. Each round checks that the listing and its claims agree.
describe('races between claims and other actions (Code0 Activity 6)', () => {
  async function expectConsistent(listingId) {
    const listing = await Listing.findById(listingId).lean();
    const claims = await Claim.find({ listing: listingId }).lean();
    const pending = claims.filter((claim) => claim.status === 'PENDING').length;
    expect(listing.claimCount).toBe(claims.length);
    expect(listing.pendingClaimCount).toBe(pending);
    return { listing, claims };
  }

  it('approve and a new claim by another user: never a pending claim on a claimed listing', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { finder, listing, claimants } = await scenario(1);
      const latecomer = await makeUser();

      const [approval, late] = await Promise.all([
        approve(finder.cookie, claimants[0].claim.id),
        as(latecomer.cookie).post(`/api/listings/${listing.id}/claims`, claimBody()),
      ]);
      expect(approval.status).toBe(200);
      expect([201, 409]).toContain(late.status);

      const { listing: stored, claims } = await expectConsistent(listing.id);
      expect(stored.status).toBe('CLAIMED');
      const statuses = claims.map((claim) => claim.status).sort();
      // The late claim either lost (409) or committed first and was then rejected.
      expect(statuses).toEqual(late.status === 201 ? ['APPROVED', 'REJECTED'] : ['APPROVED']);
    }
  });

  it('approve and a withdrawal by a competing claimant: both end decided, counters agree', async () => {
    for (let round = 0; round < 5; round += 1) {
      const { finder, listing, claimants } = await scenario(2);

      const [approval, withdrawal] = await Promise.all([
        approve(finder.cookie, claimants[0].claim.id),
        as(claimants[1].cookie).post(`/api/claims/${claimants[1].claim.id}/withdraw`),
      ]);
      expect(approval.status).toBe(200);
      expect([200, 409]).toContain(withdrawal.status);

      const { listing: stored } = await expectConsistent(listing.id);
      expect(stored.status).toBe('CLAIMED');
      const other = await Claim.findById(claimants[1].claim.id).lean();
      expect(other.status).toBe(withdrawal.status === 200 ? 'WITHDRAWN' : 'REJECTED');
    }
  });

  it('editing private details and the first claim: the edit lock is never bypassed', async () => {
    const EDITED = 'Edited private details written during the race';
    for (let round = 0; round < 5; round += 1) {
      const finder = await makeUser();
      const claimant = await makeUser();
      const listing = await createListing(finder.cookie);

      const [edit, claim] = await Promise.all([
        as(finder.cookie).patch(`/api/listings/${listing.id}`, { privateDetails: EDITED }),
        as(claimant.cookie).post(`/api/listings/${listing.id}/claims`, claimBody()),
      ]);
      expect(claim.status).toBe(201);
      expect([200, 409]).toContain(edit.status);

      const stored = await Listing.findById(listing.id).select('+privateDetails').lean();
      // 200: the edit committed before the claim. 409: the claim came first and
      // the edit was refused, so the private details are the original ones.
      expect(stored.privateDetails).toBe(edit.status === 200 ? EDITED : SECRET);
      await expectConsistent(listing.id);
    }
  });

  it('two simultaneous claims by one user make one claim even without the unique index (CL-1)', async () => {
    await Claim.collection.dropIndex('listing_1_claimant_1');
    try {
      for (let round = 0; round < 5; round += 1) {
        const finder = await makeUser();
        const claimant = await makeUser();
        const listing = await createListing(finder.cookie);

        const results = await Promise.all([
          as(claimant.cookie).post(`/api/listings/${listing.id}/claims`, claimBody()),
          as(claimant.cookie).post(`/api/listings/${listing.id}/claims`, claimBody()),
        ]);
        expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
        expect(await Claim.countDocuments({ listing: listing.id })).toBe(1);
        await expectConsistent(listing.id);
      }
    } finally {
      await Claim.createIndexes();
    }
  });
});

describe('transaction rollback (US-10 AC7)', () => {
  it('rolls back the listing change when the claim update fails mid-approval', async () => {
    const { finder, listing, claimants } = await scenario(2);
    // Simulate the claim changing between the pre-check and the transaction:
    // the listing has already been set to CLAIMED when this step matches nothing.
    vi.spyOn(Claim, 'findOneAndUpdate').mockImplementationOnce(() => ({
      select: async () => null,
    }));

    const res = await approve(finder.cookie, claimants[0].claim.id);
    expect(res.status).toBe(409);

    const { listing: stored, statuses } = await dbState(listing.id);
    expect(stored.status).toBe('OPEN');
    expect(stored.pendingClaimCount).toBe(2);
    expect(stored.claimedAt).toBeUndefined();
    expect(statuses).toEqual(['PENDING', 'PENDING']);
    expect(
      await ActivityLog.countDocuments({ action: { $in: ['CLAIM_APPROVED', 'CLAIM_REJECTED'] } }),
    ).toBe(0);
  });

  it('rolls back every change when writing the audit entry fails', async () => {
    const { finder, listing, claimants } = await scenario(2);
    vi.spyOn(ActivityLog, 'create').mockRejectedValueOnce(new Error('audit write failed'));
    vi.spyOn(console, 'error').mockImplementation(() => {}); // the handler logs the 500

    const res = await approve(finder.cookie, claimants[0].claim.id);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');

    const { listing: stored, statuses } = await dbState(listing.id);
    expect(stored.status).toBe('OPEN');
    expect(statuses).toEqual(['PENDING', 'PENDING']);
    // The finder can approve normally afterwards.
    expect((await approve(finder.cookie, claimants[0].claim.id)).status).toBe(200);
  });

  it('rolls back a claim submission when its audit entry fails', async () => {
    const finder = await makeUser();
    const claimant = await makeUser();
    const listing = await createListing(finder.cookie);
    vi.spyOn(ActivityLog, 'create').mockRejectedValueOnce(new Error('audit write failed'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await as(claimant.cookie).post(`/api/listings/${listing.id}/claims`, claimBody());
    expect(res.status).toBe(500);
    expect(await Claim.countDocuments()).toBe(0);
    expect((await dbState(listing.id)).listing).toMatchObject({
      claimCount: 0,
      pendingClaimCount: 0,
    });
  });
});

describe('activity log is append-only', () => {
  it('refuses updates and deletes through the model', async () => {
    await scenario(1);
    const entry = await ActivityLog.findOne();

    await expect(
      ActivityLog.updateOne({ _id: entry._id }, { action: 'CLAIM_APPROVED' }),
    ).rejects.toThrow('append-only');
    await expect(
      ActivityLog.findOneAndUpdate({ _id: entry._id }, { actor: entry._id }),
    ).rejects.toThrow('append-only');
    await expect(ActivityLog.deleteMany({})).rejects.toThrow('append-only');
    await expect(ActivityLog.findOneAndDelete({ _id: entry._id })).rejects.toThrow('append-only');
    entry.action = 'CLAIM_APPROVED';
    await expect(entry.save()).rejects.toThrow('append-only');
    await expect(entry.deleteOne()).rejects.toThrow('append-only');

    expect(await ActivityLog.countDocuments()).toBe(2);
  });

  it('has no HTTP endpoint that changes activity entries', async () => {
    const { finder } = await scenario(1);
    for (const method of ['get', 'post', 'patch']) {
      const res = await as(finder.cookie)[method]('/api/activity');
      expect(res.status).toBe(404);
    }
  });
});

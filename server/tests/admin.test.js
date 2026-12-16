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
import { hashPassword } from '../src/services/auth.service.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config, {
  claimRateLimit: {
    perUser: { ...CLAIM_CREATE_RATE_LIMIT.perUser, limit: 10_000 },
    perIp: { ...CLAIM_CREATE_RATE_LIMIT.perIp, limit: 10_000 },
  },
});

// Private texts that must never reach an admin (A9).
const SECRET = 'Sticker of a cat on the back, lock screen shows a dog';
const CLAIM_TEXT = 'Blue case, crack in the top-left corner, wallpaper is my dog';
const EXTRA_INFO = 'Lost it on Monday after the 10am lecture';
const HANDOVER = 'Collect from the library front desk, Mon-Fri 10-5';
const NOTE = 'The wallpaper you describe does not match';
const PRIVATE_TEXTS = [SECRET, CLAIM_TEXT, EXTRA_INFO, HANDOVER, NOTE];
const PRIVATE_FIELDS = [
  'privateDetails',
  'identifyingDetails',
  'additionalInfo',
  'handoverInstructions',
  'rejectionNote',
];

afterEach(() => {
  vi.restoreAllMocks();
});

const day = (daysAgo = 0) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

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
async function makeUser({ role = 'USER' } = {}) {
  userCount += 1;
  const user = await User.create({
    name: `${role === 'ADMIN' ? 'Admin' : 'User'} ${userCount}`,
    email: `admin-test${userCount}@example.edu`,
    passwordHash: 'not-a-real-hash',
    role,
  });
  return { user, cookie: `${AUTH_COOKIE_NAME}=${signAuthToken(user._id, config)}` };
}

function as(cookie) {
  const wrap = (req) => (cookie ? req.set('Cookie', cookie) : req);
  return {
    get: (url) => wrap(request(app).get(url)),
    post: (url, body) => wrap(request(app).post(url)).send(body),
  };
}

async function createListing(cookie, body = foundBody()) {
  const res = await as(cookie).post('/api/listings', body);
  expect(res.status).toBe(201);
  return res.body.data.listing;
}

async function submit(cookie, listingId) {
  const res = await as(cookie).post(`/api/listings/${listingId}/claims`, {
    identifyingDetails: CLAIM_TEXT,
    additionalInfo: EXTRA_INFO,
  });
  expect(res.status).toBe(201);
  return res.body.data.claim;
}

const remove = (cookie, id, reason = 'Spam listing') =>
  as(cookie).post(`/api/admin/listings/${id}/remove`, { reason });

/**
 * Walks every key and value of a response body. No key may be a private field
 * name and no string may contain a private text, at any depth.
 */
function expectNoPrivateData(body) {
  (function walk(value, path) {
    if (Array.isArray(value)) return value.forEach((item, i) => walk(item, `${path}[${i}]`));
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        expect(PRIVATE_FIELDS, `${path}.${key}`).not.toContain(key);
        walk(child, `${path}.${key}`);
      }
      return;
    }
    if (typeof value === 'string') {
      for (const text of PRIVATE_TEXTS) expect(value, path).not.toContain(text);
      for (const field of PRIVATE_FIELDS) expect(value, path).not.toContain(field);
    }
  })(body, 'body');
}

/**
 * A finder's FOUND listing with three claims: one approved (with handover
 * instructions), one rejected with a note, one pending. Every private field
 * is filled, so the privacy checks have something to leak.
 */
async function busyListing() {
  const finder = await makeUser();
  const listing = await createListing(finder.cookie);
  const claimants = [await makeUser(), await makeUser(), await makeUser()];
  const claims = [];
  for (const c of claimants) claims.push(await submit(c.cookie, listing.id));
  expect(
    (await as(finder.cookie).post(`/api/claims/${claims[1].id}/reject`, { note: NOTE })).status,
  ).toBe(200);
  return { finder, listing, claimants, claims };
}

const ROUTES = [
  ['get', '/api/admin/listings'],
  ['get', '/api/admin/listings/65a000000000000000000001'],
  ['post', '/api/admin/listings/65a000000000000000000001/remove'],
  ['get', '/api/admin/activity'],
  ['get', '/api/admin/users'],
  ['get', '/api/admin/overview'],
  ['post', '/api/admin/users/65a000000000000000000001/suspend'],
  ['post', '/api/admin/users/65a000000000000000000001/reinstate'],
];

describe('admin access (FR-53)', () => {
  it.each(ROUTES)('%s %s: 401 without a session, 403 for a USER', async (method, url) => {
    const signedOut = await request(app)[method](url).send({ reason: 'Spam listing' });
    expect(signedOut.status).toBe(401);

    const { cookie } = await makeUser();
    const res = await as(cookie)[method](url, { reason: 'Spam listing' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('does not let a USER remove a listing', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    expect((await remove(cookie, listing.id)).status).toBe(403);
    expect((await Listing.findById(listing.id).lean()).status).toBe('OPEN');
  });
});

describe('GET /api/admin/listings (FR-50)', () => {
  it('lists every status, including CLOSED and REMOVED, and filters by any of them', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { cookie } = await makeUser();
    const ids = {};
    for (const status of ['OPEN', 'CLAIMED', 'RECOVERED', 'CLOSED', 'REMOVED']) {
      const listing = await createListing(cookie, foundBody({ title: `Phone ${status}` }));
      await Listing.collection.updateOne(
        { _id: Listing.castObject({ _id: listing.id })._id },
        {
          $set: { status },
        },
      );
      ids[status] = listing.id;
    }

    const all = await as(admin.cookie).get('/api/admin/listings');
    expect(all.status).toBe(200);
    expect(all.body.data.total).toBe(5);
    expect(all.body.data.items.map((item) => item.status).sort()).toEqual([
      'CLAIMED',
      'CLOSED',
      'OPEN',
      'RECOVERED',
      'REMOVED',
    ]);
    expectNoPrivateData(all.body);

    const removed = await as(admin.cookie).get('/api/admin/listings?status=REMOVED');
    expect(removed.body.data.items.map((item) => item.id)).toEqual([ids.REMOVED]);

    // A USER still can't ask Browse for CLOSED or REMOVED (R-9).
    expect((await as(cookie).get('/api/listings?status=REMOVED')).status).toBe(400);
  });

  it('uses the Browse search and filters, and includes suspended creators', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { cookie } = await makeUser();
    await createListing(
      cookie,
      foundBody({ title: 'Blue water bottle', category: 'Water Bottles' }),
    );
    const keys = await createListing(cookie, foundBody({ title: 'Red keys', category: 'Keys' }));
    await Listing.collection.updateOne(
      { _id: Listing.castObject({ _id: keys.id })._id },
      { $set: { creatorSuspended: true } },
    );

    const search = await as(admin.cookie).get('/api/admin/listings?q=bottle%20blue');
    expect(search.body.data.items.map((i) => i.title)).toEqual(['Blue water bottle']);
    const byCategory = await as(admin.cookie).get('/api/admin/listings?category=Keys&status=OPEN');
    expect(byCategory.body.data.items.map((i) => i.id)).toEqual([keys.id]);

    const bad = await as(admin.cookie).get('/api/admin/listings?status=GONE&sort=sideways');
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.details.fields).sort()).toEqual(['sort', 'status']);
  });
});

describe('admin privacy (A9, FR-55)', () => {
  it('never returns a private field name or text from any admin endpoint', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    // An edit of the private details is logged by field name; that name must not reach admins either.
    const { cookie: editor } = await makeUser();
    const edited = await createListing(editor);
    const edit = await request(app)
      .patch(`/api/listings/${edited.id}`)
      .set('Cookie', editor)
      .send({ privateDetails: `${SECRET} (edited)` });
    expect(edit.status).toBe(200);

    const { finder, listing, claims } = await busyListing();
    expect(
      (
        await as(finder.cookie).post(`/api/claims/${claims[0].id}/approve`, {
          handoverInstructions: HANDOVER,
        })
      ).status,
    ).toBe(200);

    const responses = [
      await as(admin.cookie).get('/api/admin/listings'),
      await as(admin.cookie).get(`/api/admin/listings/${listing.id}`),
      await as(admin.cookie).get('/api/admin/activity'),
      await remove(admin.cookie, listing.id),
      await as(admin.cookie).get(`/api/admin/listings/${listing.id}`),
      await as(admin.cookie).get('/api/admin/activity'),
    ];
    for (const res of responses) {
      expect(res.status).toBe(200);
      expectNoPrivateData(res.body);
    }
  });

  it('shows the creator, and every claim with its status, timestamps and claimant', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { finder, listing, claimants } = await busyListing();

    const res = await as(admin.cookie).get(`/api/admin/listings/${listing.id}`);
    expect(res.status).toBe(200);
    const { listing: detail, claims } = res.body.data;
    expect(detail.creator).toEqual({
      id: finder.user.id,
      name: finder.user.name,
      email: finder.user.email,
    });
    expect(detail.title).toBe('Black phone');
    expect(claims.map((c) => c.status)).toEqual(['PENDING', 'REJECTED', 'PENDING']);
    expect(claims.map((c) => c.claimant.email)).toEqual(claimants.map((c) => c.user.email));
    for (const claim of claims) {
      expect(Object.keys(claim).sort()).toEqual([
        'claimant',
        'createdAt',
        'decidedAt',
        'id',
        'status',
        'updatedAt',
      ]);
    }
  });

  it('answers 404 for a missing or malformed listing id', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    expect(
      (await as(admin.cookie).get('/api/admin/listings/65a000000000000000000001')).status,
    ).toBe(404);
    expect((await as(admin.cookie).get('/api/admin/listings/not-an-id')).status).toBe(404);
    expect((await remove(admin.cookie, 'not-an-id')).status).toBe(404);
  });
});

describe('POST /api/admin/listings/:id/remove (FR-51, US-15)', () => {
  it('removes the listing, cancels pending claims, and logs it for the creator', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { finder, listing, claimants, claims } = await busyListing();

    const res = await remove(admin.cookie, listing.id, '  Duplicate of another listing  ');
    expect(res.status).toBe(200);
    expect(res.body.data.listing).toMatchObject({
      status: 'REMOVED',
      removedReason: 'Duplicate of another listing',
      pendingClaimCount: 0,
    });
    expect(res.body.data.listing.removedAt).toEqual(expect.any(String));

    const stored = await Listing.findById(listing.id).lean();
    expect(stored).toMatchObject({ status: 'REMOVED', pendingClaimCount: 0, claimCount: 3 });
    const statuses = await Promise.all(
      claims.map(async (c) => (await Claim.findById(c.id).lean()).status),
    );
    // The rejected claim keeps its decision; both pending ones are cancelled.
    expect(statuses).toEqual(['CANCELLED', 'REJECTED', 'CANCELLED']);

    const cancelled = await ActivityLog.find({ action: 'CLAIM_CANCELLED' }).lean();
    expect(cancelled).toHaveLength(2);
    expect(cancelled.every((e) => e.metadata.cause === 'LISTING_REMOVED')).toBe(true);
    const removedEntry = await ActivityLog.findOne({ action: 'LISTING_REMOVED' }).lean();
    expect(String(removedEntry.actor)).toBe(admin.user.id);
    expect(removedEntry.participants.map(String)).toEqual([finder.user.id]);

    // Gone from Browse and from other users; the creator sees it as REMOVED.
    const browse = await as(claimants[0].cookie).get('/api/listings');
    expect(browse.body.data.items.map((i) => i.id)).not.toContain(listing.id);
    expect((await as(claimants[0].cookie).get(`/api/listings/${listing.id}`)).status).toBe(404);
    const mine = await as(finder.cookie).get('/api/listings/mine');
    expect(mine.body.data.items).toEqual([
      expect.objectContaining({
        id: listing.id,
        status: 'REMOVED',
        removedReason: 'Duplicate of another listing',
      }),
    ]);
  });

  it('keeps an APPROVED claim approved, and hides the contact details', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { finder, listing, claimants, claims } = await busyListing();
    await as(finder.cookie).post(`/api/claims/${claims[0].id}/approve`, {
      handoverInstructions: HANDOVER,
    });

    expect((await remove(admin.cookie, listing.id)).status).toBe(200);
    expect((await Claim.findById(claims[0].id).lean()).status).toBe('APPROVED');
    // The claimant no longer sees the finder's contact or the handover (R-10).
    const mine = await as(claimants[0].cookie).get('/api/claims/mine');
    expect(JSON.stringify(mine.body)).not.toContain(HANDOVER);
    expect(JSON.stringify(mine.body)).not.toContain(finder.user.email);
  });

  it('answers 409 to a second removal, and requires a reason', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);

    const noReason = await as(admin.cookie).post(`/api/admin/listings/${listing.id}/remove`, {});
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.details.fields.reason).toBeDefined();
    expect((await remove(admin.cookie, listing.id, 'x')).status).toBe(400);
    expect((await remove(admin.cookie, listing.id, 'y'.repeat(501))).status).toBe(400);

    expect((await remove(admin.cookie, listing.id)).status).toBe(200);
    const again = await remove(admin.cookie, listing.id);
    expect(again.status).toBe(409);
    expect(await ActivityLog.countDocuments({ action: 'LISTING_REMOVED' })).toBe(1);
  });

  it('rolls back every change when writing the activity entry fails', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { listing, claims } = await busyListing();
    const before = await ActivityLog.countDocuments();
    vi.spyOn(ActivityLog, 'create').mockRejectedValueOnce(new Error('audit write failed'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await remove(admin.cookie, listing.id);
    expect(res.status).toBe(500);

    const stored = await Listing.findById(listing.id).lean();
    expect(stored).toMatchObject({ status: 'OPEN', pendingClaimCount: 2 });
    expect(stored.removedReason).toBeUndefined();
    const statuses = await Promise.all(
      claims.map(async (c) => (await Claim.findById(c.id).lean()).status),
    );
    expect(statuses).toEqual(['PENDING', 'REJECTED', 'PENDING']);
    expect(await ActivityLog.countDocuments()).toBe(before);
  });

  it('leaves consistent data when a removal races an approval (5 rounds)', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    for (let round = 0; round < 5; round += 1) {
      const { finder, listing, claims } = await busyListing();

      const [removal, approval] = await Promise.all([
        remove(admin.cookie, listing.id),
        as(finder.cookie).post(`/api/claims/${claims[0].id}/approve`, {
          handoverInstructions: HANDOVER,
        }),
      ]);
      expect(removal.status).toBe(200);
      expect([200, 409]).toContain(approval.status);

      const stored = await Listing.findById(listing.id).lean();
      const all = await Claim.find({ listing: listing.id }).sort({ createdAt: 1, _id: 1 }).lean();
      const statuses = all.map((c) => c.status);
      expect(stored.status).toBe('REMOVED');
      expect(stored.pendingClaimCount).toBe(0);
      expect(statuses).not.toContain('PENDING');
      // Approved first, then removed: the approval stands and the other pending
      // claim was rejected by it. Removed first: the approval lost.
      expect(statuses).toEqual(
        approval.status === 200
          ? ['APPROVED', 'REJECTED', 'REJECTED']
          : ['CANCELLED', 'REJECTED', 'CANCELLED'],
      );
    }
  });
});

describe('GET /api/admin/activity (FR-52, US-16)', () => {
  it('returns every entry newest first, with the actor name and role, paginated', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { finder, listing } = await busyListing();
    await remove(admin.cookie, listing.id);

    const res = await as(admin.cookie).get('/api/admin/activity?limit=3');
    expect(res.status).toBe(200);
    const { items, total, totalPages } = res.body.data;
    // Created, 3 submitted, 1 rejected, 2 cancelled, removed.
    expect(total).toBe(8);
    expect(totalPages).toBe(3);
    expect(items).toHaveLength(3);
    const first = items[0];
    expect(first).toMatchObject({
      action: 'LISTING_REMOVED',
      actor: { id: admin.user.id, name: admin.user.name, role: 'ADMIN' },
      listingId: listing.id,
      listingTitle: 'Black phone',
    });
    expect(Object.keys(first.actor).sort()).toEqual(['id', 'name', 'role']);
    const times = items.map((i) => new Date(i.createdAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    const last = await as(admin.cookie).get('/api/admin/activity?limit=3&page=3');
    expect(last.body.data.items.at(-1)).toMatchObject({
      action: 'LISTING_CREATED',
      actor: { id: finder.user.id, role: 'USER' },
    });
    expectNoPrivateData(res.body);
    expectNoPrivateData(last.body);
  });

  it('records entries about a user (targetUser) without a listing', async () => {
    const { recordActivity } = await import('../src/services/activity.service.js');
    const admin = await makeUser({ role: 'ADMIN' });
    const target = await makeUser();
    await recordActivity({
      action: 'USER_SUSPENDED',
      actor: admin.user._id,
      targetUser: target.user._id,
      participants: [target.user._id],
    });
    await expect(
      recordActivity({ action: 'USER_SUSPENDED', actor: admin.user._id, participants: [] }),
    ).rejects.toThrow(/listing or a targetUser/);

    const res = await as(admin.cookie).get('/api/admin/activity');
    expect(res.body.data.items[0]).toMatchObject({
      action: 'USER_SUSPENDED',
      listingId: null,
      targetUser: { id: target.user.id, name: target.user.name },
    });
  });
});

describe('admin user management (FR-56, FR-57, US-17)', () => {
  const suspend = (cookie, id, reason = 'Posting spam listings') =>
    as(cookie).post(`/api/admin/users/${id}/suspend`, { reason });
  const reinstate = (cookie, id) => as(cookie).post(`/api/admin/users/${id}/reinstate`, {});

  it('lists and searches users with only name, email, role, status and createdAt', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const target = await makeUser();
    await makeUser();

    const all = await as(admin.cookie).get('/api/admin/users?limit=2');
    expect(all.status).toBe(200);
    expect(all.body.data).toMatchObject({ total: 3, totalPages: 2, page: 1 });
    expect(all.body.data.items).toHaveLength(2);
    expect(Object.keys(all.body.data.items[0]).sort()).toEqual(
      ['createdAt', 'email', 'id', 'name', 'role', 'status'].sort(),
    );

    const byEmail = await as(admin.cookie).get(
      `/api/admin/users?q=${encodeURIComponent(target.user.email.toUpperCase())}`,
    );
    expect(byEmail.body.data.items.map((u) => u.id)).toEqual([String(target.user._id)]);
    const byName = await as(admin.cookie).get(`/api/admin/users?q=${target.user.name}`);
    expect(byName.body.data.items.map((u) => u.id)).toEqual([String(target.user._id)]);
    // Regex characters are literal text, not a pattern that matches everyone.
    expect((await as(admin.cookie).get('/api/admin/users?q=.*')).body.data.total).toBe(0);
    expect((await as(admin.cookie).get(`/api/admin/users?q=${'a'.repeat(101)}`)).status).toBe(400);
  });

  it('checks yourself (400), then an admin target (403), then a missing user (404)', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const otherAdmin = await makeUser({ role: 'ADMIN' });

    const self = await suspend(admin.cookie, admin.user._id);
    expect(self.status).toBe(400);
    expect((await reinstate(admin.cookie, admin.user._id)).status).toBe(400);
    const adminTarget = await suspend(admin.cookie, otherAdmin.user._id);
    expect(adminTarget.status).toBe(403);
    expect((await suspend(admin.cookie, '65a000000000000000000001')).status).toBe(404);
    expect((await suspend(admin.cookie, 'not-an-id')).status).toBe(404);
    expect((await User.findById(otherAdmin.user._id)).status).toBe('ACTIVE');
  });

  it('requires a reason, and answers 409 to a double suspend or reinstate', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { user } = await makeUser();

    expect((await suspend(admin.cookie, user._id, '')).status).toBe(400);
    expect((await suspend(admin.cookie, user._id, 'x'.repeat(501))).status).toBe(400);
    expect((await reinstate(admin.cookie, user._id)).status).toBe(409);

    const first = await suspend(admin.cookie, user._id);
    expect(first.status).toBe(200);
    expect(first.body.data.user).toMatchObject({ id: String(user._id), status: 'SUSPENDED' });
    expect((await suspend(admin.cookie, user._id)).status).toBe(409);
    expect((await User.findById(user._id).lean()).suspendedReason).toBe('Posting spam listings');

    expect((await reinstate(admin.cookie, user._id)).status).toBe(200);
    expect((await reinstate(admin.cookie, user._id)).status).toBe(409);
    expect(await User.findById(user._id).lean()).toMatchObject({ status: 'ACTIVE' });
    expect((await User.findById(user._id).lean()).suspendedReason).toBeUndefined();
  });

  it('ends the existing session and blocks login, until reinstated', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const password = 'correct horse battery';
    const user = await User.create({
      name: 'Login User',
      email: 'login-user@example.edu',
      passwordHash: await hashPassword(password),
    });
    const login = () => request(app).post('/api/auth/login').send({ email: user.email, password });
    const session = (await login()).headers['set-cookie'];

    await suspend(admin.cookie, user._id);
    const me = await request(app).get('/api/auth/me').set('Cookie', session);
    expect(me.status).toBe(403);
    expect(me.body.error.code).toBe('ACCOUNT_SUSPENDED');
    const blocked = await login();
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_SUSPENDED');

    await reinstate(admin.cookie, user._id);
    expect((await login()).status).toBe(200);
  });

  it('hides their OPEN listings from Browse until reinstated, without changing statuses', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const creator = await makeUser();
    const viewer = await makeUser();
    const listing = await createListing(creator.cookie);
    const browseIds = async () =>
      (await as(viewer.cookie).get('/api/listings')).body.data.items.map((l) => l.id);

    expect(await browseIds()).toContain(listing.id);
    await suspend(admin.cookie, creator.user._id);
    expect(await browseIds()).not.toContain(listing.id);
    expect((await Listing.findById(listing.id)).status).toBe('OPEN');

    await reinstate(admin.cookie, creator.user._id);
    expect(await browseIds()).toContain(listing.id);
  });

  it("blocks approving a suspended user's pending claim, and leaves it PENDING", async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const finder = await makeUser();
    const claimant = await makeUser();
    const listing = await createListing(finder.cookie);
    const claim = await submit(claimant.cookie, listing.id);

    await suspend(admin.cookie, claimant.user._id);
    const approve = await as(finder.cookie).post(`/api/claims/${claim.id}/approve`, {
      handoverInstructions: HANDOVER,
    });
    expect(approve.status).toBe(409);
    expect((await Claim.findById(claim.id)).status).toBe('PENDING');
    expect((await Listing.findById(listing.id)).status).toBe('OPEN');
  });

  it('logs both actions with the user as a participant, and never sends a password hash', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { user } = await makeUser();
    const bodies = [
      (await as(admin.cookie).get('/api/admin/users')).body,
      (await suspend(admin.cookie, user._id)).body,
      (await reinstate(admin.cookie, user._id)).body,
    ];
    for (const body of bodies) {
      expect(JSON.stringify(body)).not.toMatch(/passwordHash|not-a-real-hash|suspendedReason/);
    }

    const entries = await ActivityLog.find({ targetUser: user._id }).sort({ createdAt: 1 }).lean();
    expect(entries.map((e) => e.action)).toEqual(['USER_SUSPENDED', 'USER_REINSTATED']);
    for (const e of entries) {
      expect(String(e.actor)).toBe(String(admin.user._id));
      expect(e.participants.map(String)).toEqual([String(user._id)]);
    }
    const feed = await as(admin.cookie).get('/api/admin/activity');
    expect(feed.body.data.items[0]).toMatchObject({
      action: 'USER_REINSTATED',
      targetUser: { id: String(user._id) },
    });
  });

  it('rolls back the suspension when writing the activity entry fails', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const creator = await makeUser();
    const listing = await createListing(creator.cookie);
    vi.spyOn(ActivityLog, 'create').mockRejectedValueOnce(new Error('write failed'));

    expect((await suspend(admin.cookie, creator.user._id)).status).toBe(500);
    expect((await User.findById(creator.user._id)).status).toBe('ACTIVE');
    expect((await Listing.findById(listing.id)).creatorSuspended).toBe(false);
  });
});

describe('GET /api/admin/overview (FR-54)', () => {
  it('counts listings and claims by status, with zeros for empty statuses', async () => {
    const admin = await makeUser({ role: 'ADMIN' });
    const { listing } = await busyListing(); // one rejected and two pending claims
    const finder = await makeUser();
    await createListing(finder.cookie);
    expect((await remove(admin.cookie, listing.id)).status).toBe(200);

    const res = await as(admin.cookie).get('/api/admin/overview');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      listings: { OPEN: 1, CLAIMED: 0, RECOVERED: 0, CLOSED: 0, REMOVED: 1 },
      claims: { PENDING: 0, APPROVED: 0, REJECTED: 1, WITHDRAWN: 0, CANCELLED: 2 },
    });
  });
});

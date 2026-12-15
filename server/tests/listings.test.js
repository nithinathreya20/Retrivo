import { describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Listing } from '../src/models/Listing.js';
import { ActivityLog } from '../src/models/ActivityLog.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/authCookie.js';
import { useTestDatabase } from './support/db.js';
import { testConfig } from './helpers.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);

const SECRET = 'Sticker of a cat on the back, lock screen shows a dog';

/** YYYY-MM-DD for `daysAgo` days before today (UTC). */
function day(daysAgo = 0) {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
}

const foundBody = (overrides = {}) => ({
  type: 'FOUND',
  title: 'Black backpack',
  description: 'Black backpack with a laptop sleeve',
  category: 'Bags',
  location: 'Main library, 2nd floor',
  eventDate: day(1),
  privateDetails: SECRET,
  ...overrides,
});

const lostBody = (overrides = {}) => ({
  type: 'LOST',
  title: 'Blue water bottle',
  description: 'Steel bottle, dented at the bottom',
  category: 'Water Bottles',
  location: 'Sports complex',
  eventDate: day(2),
  ...overrides,
});

// Users are inserted directly with a placeholder hash: these tests are about
// listings, and skipping bcrypt keeps them fast. Sessions use the real token.
let userCount = 0;
async function makeUser({ role = 'USER', status = 'ACTIVE' } = {}) {
  userCount += 1;
  const user = await User.create({
    name: `User ${userCount}`,
    email: `user${userCount}@example.edu`,
    passwordHash: 'not-a-real-hash',
    role,
    status,
  });
  return { user, cookie: `${AUTH_COOKIE_NAME}=${signAuthToken(user._id, config)}` };
}

function as(cookie) {
  const wrap = (req) => (cookie ? req.set('Cookie', cookie) : req);
  return {
    get: (url) => wrap(request(app).get(url)),
    post: (url, body) => wrap(request(app).post(url)).send(body),
    patch: (url, body) => wrap(request(app).patch(url)).send(body),
  };
}

async function createListing(cookie, body = foundBody()) {
  const res = await as(cookie).post('/api/listings', body);
  expect(res.status).toBe(201);
  return res.body.data.listing;
}

/** Fails if a response leaks private details or the reporter, anywhere in the body. */
function expectNoPrivateData(body) {
  const json = JSON.stringify(body);
  expect(json).not.toContain(SECRET);
  expect(json).not.toContain('privateDetails');
  expect(json).not.toContain('createdBy');
  expect(json).not.toContain('creatorSuspended');
  expect(json).not.toContain('__v');
}

const missingId = () => new mongoose.Types.ObjectId().toString();

describe('POST /api/listings (create)', () => {
  it('creates a FOUND listing owned by the session user, OPEN, with an activity entry', async () => {
    const { user, cookie } = await makeUser();
    const res = await as(cookie).post('/api/listings', foundBody());

    expect(res.status).toBe(201);
    expect(res.body.data.listing).toMatchObject({
      id: expect.any(String),
      type: 'FOUND',
      title: 'Black backpack',
      category: 'Bags',
      eventDate: day(1),
      status: 'OPEN',
    });
    expectNoPrivateData(res.body);

    const stored = await Listing.findById(res.body.data.listing.id).select('+privateDetails');
    expect(String(stored.createdBy)).toBe(String(user._id));
    expect(stored.privateDetails).toBe(SECRET);

    const activity = await ActivityLog.find({ listing: stored._id }).lean();
    expect(activity).toHaveLength(1);
    expect(activity[0]).toMatchObject({ action: 'LISTING_CREATED' });
    expect(String(activity[0].actor)).toBe(String(user._id));
  });

  it('creates a LOST listing and drops any private details sent with it', async () => {
    const { cookie } = await makeUser();
    const res = await as(cookie).post('/api/listings', lostBody({ privateDetails: SECRET }));

    expect(res.status).toBe(201);
    expect(res.body.data.listing.type).toBe('LOST');
    const stored = await Listing.findById(res.body.data.listing.id).select('+privateDetails');
    expect(stored.privateDetails).toBeUndefined();
  });

  it('requires private details on FOUND listings', async () => {
    const { cookie } = await makeUser();
    const res = await as(cookie).post('/api/listings', foundBody({ privateDetails: undefined }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.privateDetails).toMatch(/required/);
  });

  it('reports every invalid field at once', async () => {
    const { cookie } = await makeUser();
    const res = await as(cookie).post('/api/listings', {
      type: 'FOUND',
      title: 'ab',
      description: 'short',
      category: 'Spaceships',
      location: '',
      eventDate: day(-5),
      privateDetails: 'tiny',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details.fields).sort()).toEqual(
      ['category', 'description', 'eventDate', 'location', 'privateDetails', 'title'].sort(),
    );
    expect(await Listing.countDocuments()).toBe(0);
  });

  it.each([
    ['a missing type', { type: undefined }, 'type'],
    ['an unknown type', { type: 'STOLEN' }, 'type'],
    ['a date more than 365 days ago', { eventDate: day(400) }, 'eventDate'],
    ['a future date', { eventDate: day(-3) }, 'eventDate'],
    ['a malformed date', { eventDate: '14/12/2026' }, 'eventDate'],
    ['an object instead of a string', { title: { $gt: '' } }, 'title'],
  ])('rejects %s', async (_label, overrides, field) => {
    const { cookie } = await makeUser();
    const res = await as(cookie).post('/api/listings', foundBody(overrides));
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields[field]).toBeDefined();
  });

  it('ignores createdBy, status, creatorSuspended and other internal fields (R-16)', async () => {
    const { user, cookie } = await makeUser();
    const { user: victim } = await makeUser();
    const res = await as(cookie).post(
      '/api/listings',
      foundBody({
        createdBy: String(victim._id),
        status: 'RECOVERED',
        creatorSuspended: true,
        _id: missingId(),
        createdAt: '2020-01-01T00:00:00.000Z',
        removedReason: 'x',
      }),
    );

    expect(res.status).toBe(201);
    const stored = await Listing.findById(res.body.data.listing.id).lean();
    expect(String(stored.createdBy)).toBe(String(user._id));
    expect(stored.status).toBe('OPEN');
    expect(stored.creatorSuspended).toBe(false);
    expect(stored.removedReason).toBeUndefined();
    expect(stored.createdAt.getFullYear()).toBeGreaterThan(2020);
  });

  it('rejects signed-out users with 401', async () => {
    const res = await as(null).post('/api/listings', foundBody());
    expect(res.status).toBe(401);
    expect(await Listing.countDocuments()).toBe(0);
  });

  it('rejects admins with 403: they moderate, not report (R-2)', async () => {
    const { cookie } = await makeUser({ role: 'ADMIN' });
    const res = await as(cookie).post('/api/listings', foundBody());
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});

describe('privacy of public responses (FR-12, NFR-P5)', () => {
  it('browse results never include private details or the reporter', async () => {
    const { cookie: finder } = await makeUser();
    const { cookie: other } = await makeUser();
    await createListing(finder);
    await createListing(finder, lostBody());

    const res = await as(other).get('/api/listings');
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
    expectNoPrivateData(res.body);
    expect(Object.keys(res.body.data.items[0]).sort()).toEqual(
      [
        'category',
        'createdAt',
        'description',
        'eventDate',
        'id',
        'location',
        'status',
        'title',
        'type',
      ].sort(),
    );
  });

  it('the detail endpoint never includes private details, for other users or the creator', async () => {
    const { cookie: finder } = await makeUser();
    const { cookie: other } = await makeUser();
    const listing = await createListing(finder);

    const asOther = await as(other).get(`/api/listings/${listing.id}`);
    expect(asOther.status).toBe(200);
    expect(asOther.body.data.viewer).toEqual({ isOwner: false, myClaim: null });
    expectNoPrivateData(asOther.body);

    const asCreator = await as(finder).get(`/api/listings/${listing.id}`);
    expect(asCreator.status).toBe(200);
    expect(asCreator.body.data.viewer).toEqual({ isOwner: true, myClaim: null });
    expectNoPrivateData(asCreator.body);
  });

  it('search matching the private text does not find or reveal it', async () => {
    const { cookie: finder } = await makeUser();
    const { cookie: other } = await makeUser();
    await createListing(finder);

    const res = await as(other).get('/api/listings').query({ q: 'cat on the back' });
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(0);
  });

  it('My listings never include private details', async () => {
    const { cookie } = await makeUser();
    await createListing(cookie);
    const res = await as(cookie).get('/api/listings/mine');
    expect(res.status).toBe(200);
    expectNoPrivateData(res.body);
  });

  it('activity entries never contain private details', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    await as(cookie).patch(`/api/listings/${listing.id}`, {
      privateDetails: 'A new secret: initials JD scratched inside',
    });
    const entries = await ActivityLog.find().lean();
    expect(entries).toHaveLength(2);
    const json = JSON.stringify(entries);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain('initials JD');
    expect(entries[1].metadata.changedFields).toEqual(['privateDetails']);
  });
});

describe('GET /api/listings/:id/private (creator only)', () => {
  it('returns the private details to the creator', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const res = await as(cookie).get(`/api/listings/${listing.id}/private`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { privateDetails: SECRET } });
  });

  it('returns null for a LOST listing', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie, lostBody());
    const res = await as(cookie).get(`/api/listings/${listing.id}/private`);
    expect(res.body).toEqual({ data: { privateDetails: null } });
  });

  it('answers 404 to other users and to admins, without revealing anything (NFR-S5, A9)', async () => {
    const { cookie: finder } = await makeUser();
    const { cookie: other } = await makeUser();
    const { cookie: admin } = await makeUser({ role: 'ADMIN' });
    const listing = await createListing(finder);

    for (const cookie of [other, admin]) {
      const res = await as(cookie).get(`/api/listings/${listing.id}/private`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
      expect(JSON.stringify(res.body)).not.toContain(SECRET);
    }
  });

  it('answers 401 without a session', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const res = await as(null).get(`/api/listings/${listing.id}/private`);
    expect(res.status).toBe(401);
  });
});

describe('GET /api/listings (browse, filters, pagination)', () => {
  it('requires a session (A3)', async () => {
    const res = await as(null).get('/api/listings');
    expect(res.status).toBe(401);
  });

  it('paginates 12 per page by default, newest first, with totals', async () => {
    const { cookie } = await makeUser();
    for (let i = 0; i < 15; i += 1) {
      await createListing(cookie, lostBody({ title: `Item number ${String(i).padStart(2, '0')}` }));
    }

    const first = await as(cookie).get('/api/listings');
    expect(first.body.data).toMatchObject({ page: 1, limit: 12, total: 15, totalPages: 2 });
    expect(first.body.data.items).toHaveLength(12);
    expect(first.body.data.items[0].title).toBe('Item number 14');

    const second = await as(cookie).get('/api/listings').query({ page: 2 });
    expect(second.body.data.items).toHaveLength(3);
    expect(second.body.data.items.at(-1).title).toBe('Item number 00');

    const oldest = await as(cookie).get('/api/listings').query({ sort: 'oldest', limit: 1 });
    expect(oldest.body.data.items[0].title).toBe('Item number 00');
  });

  it('caps limit at 50 and rejects an invalid page', async () => {
    const { cookie } = await makeUser();
    const capped = await as(cookie).get('/api/listings').query({ limit: 500 });
    expect(capped.status).toBe(200);
    expect(capped.body.data.limit).toBe(50);

    for (const page of ['0', '-1', 'abc', '1.5']) {
      const res = await as(cookie).get('/api/listings').query({ page });
      expect(res.status).toBe(400);
      expect(res.body.error.details.fields.page).toBeDefined();
    }
  });

  it('filters by type, category, location and keyword, combined', async () => {
    const { cookie } = await makeUser();
    await createListing(cookie, foundBody({ title: 'Black backpack' }));
    await createListing(cookie, foundBody({ title: 'Silver keys', category: 'Keys' }));
    await createListing(cookie, lostBody({ title: 'Blue Water Bottle' }));
    await createListing(
      cookie,
      lostBody({ title: 'Red umbrella', description: 'Folding umbrella', location: 'Cafeteria' }),
    );

    const titles = async (query) => {
      const res = await as(cookie).get('/api/listings').query(query);
      expect(res.status).toBe(200);
      return res.body.data.items.map((item) => item.title).sort();
    };

    expect(await titles({ type: 'FOUND' })).toEqual(['Black backpack', 'Silver keys']);
    expect(await titles({ category: 'Keys' })).toEqual(['Silver keys']);
    expect(await titles({ q: 'bott' })).toEqual(['Blue Water Bottle']); // US-07 AC2
    expect(await titles({ q: 'CAFETERIA' })).toEqual(['Red umbrella']); // searches location
    expect(await titles({ location: 'sports' })).toEqual(['Blue Water Bottle']);
    expect(await titles({ type: 'LOST', q: 'red' })).toEqual(['Red umbrella']);
    expect(await titles({ type: 'FOUND', category: 'Bags', q: 'laptop' })).toEqual([
      'Black backpack',
    ]);
  });

  it('treats special characters in q as plain text (US-07 AC4)', async () => {
    const { cookie } = await makeUser();
    await createListing(cookie, lostBody({ title: 'Calculator (fx-991)' }));

    const literal = await as(cookie).get('/api/listings').query({ q: '(fx-991)' });
    expect(literal.body.data.total).toBe(1);

    const pattern = await as(cookie).get('/api/listings').query({ q: '.*(' });
    expect(pattern.status).toBe(200);
    expect(pattern.body.data.total).toBe(0);
  });

  it('shows OPEN by default; CLAIMED and RECOVERED on request; CLOSED and REMOVED are 400 (R-9)', async () => {
    const { cookie } = await makeUser();
    const open = await createListing(cookie, lostBody({ title: 'Still open' }));
    const recovered = await createListing(cookie, lostBody({ title: 'Got it back' }));
    const closed = await createListing(cookie, lostBody({ title: 'Closed one' }));
    await as(cookie).post(`/api/listings/${recovered.id}/recover`);
    await as(cookie).post(`/api/listings/${closed.id}/close`, {});

    const byDefault = await as(cookie).get('/api/listings');
    expect(byDefault.body.data.items.map((i) => i.id)).toEqual([open.id]);

    const rec = await as(cookie).get('/api/listings').query({ status: 'RECOVERED' });
    expect(rec.body.data.items.map((i) => i.id)).toEqual([recovered.id]);

    for (const status of ['CLOSED', 'REMOVED', 'open']) {
      const res = await as(cookie).get('/api/listings').query({ status });
      expect(res.status).toBe(400);
    }
  });

  it("hides suspended creators' open listings (R-11)", async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    await Listing.updateOne({ _id: listing.id }, { creatorSuspended: true });

    const res = await as(cookie).get('/api/listings');
    expect(res.body.data.total).toBe(0);
  });

  it('rejects a repeated key, which would arrive as an array (NFR-S8)', async () => {
    const { cookie } = await makeUser();
    const res = await as(cookie).get('/api/listings?type=LOST&type=FOUND');
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.type).toBeDefined();
  });

  it('never turns query keys into MongoDB operators (NFR-S8)', async () => {
    // Express 5's simple query parser keeps "type[$ne]" as a literal key name,
    // which isn't in the schema and is stripped: no operator reaches MongoDB.
    const { cookie } = await makeUser();
    await createListing(cookie, lostBody());
    await createListing(cookie, foundBody());
    for (const query of ['type[$ne]=LOST', 'status[$in]=CLOSED', 'q[$regex]=.*']) {
      const res = await as(cookie).get(`/api/listings?${query}`);
      expect(res.status).toBe(200);
      expect(res.body.data.items.map((i) => i.status)).toEqual(['OPEN', 'OPEN']);
      expect(res.body.data.total).toBe(2);
    }
  });
});

describe('GET /api/listings/:id (detail)', () => {
  it('answers 404 for a malformed or unknown id', async () => {
    const { cookie } = await makeUser();
    for (const id of ['not-an-id', '123', missingId()]) {
      const res = await as(cookie).get(`/api/listings/${id}`);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });

  it('shows a closed listing only to its creator', async () => {
    const { cookie: creator } = await makeUser();
    const { cookie: other } = await makeUser();
    const listing = await createListing(creator);
    await as(creator).post(`/api/listings/${listing.id}/close`, { reason: 'Gave it to security' });

    expect((await as(other).get(`/api/listings/${listing.id}`)).status).toBe(404);
    const own = await as(creator).get(`/api/listings/${listing.id}`);
    expect(own.status).toBe(200);
    expect(own.body.data.listing).toMatchObject({
      status: 'CLOSED',
      closedReason: 'Gave it to security',
    });
  });
});

describe('GET /api/listings/mine', () => {
  it("returns only the user's own listings, in every status, newest first", async () => {
    const { cookie } = await makeUser();
    const { cookie: other } = await makeUser();
    const first = await createListing(cookie, lostBody({ title: 'First' }));
    const second = await createListing(cookie, foundBody({ title: 'Second' }));
    await createListing(other, lostBody({ title: 'Not mine' }));
    await as(cookie).post(`/api/listings/${first.id}/close`, {});

    const res = await as(cookie).get('/api/listings/mine');
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.items.map((i) => [i.id, i.status])).toEqual([
      [second.id, 'OPEN'],
      [first.id, 'CLOSED'],
    ]);
  });

  it('requires a session', async () => {
    expect((await as(null).get('/api/listings/mine')).status).toBe(401);
  });
});

describe('PATCH /api/listings/:id (edit)', () => {
  it('lets the creator edit public fields and private details', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const res = await as(cookie).patch(`/api/listings/${listing.id}`, {
      title: 'Black Jansport backpack',
      privateDetails: 'Name tag inside says J. Doe, blue pen in front pocket',
    });

    expect(res.status).toBe(200);
    expect(res.body.data.listing.title).toBe('Black Jansport backpack');
    expectNoPrivateData(res.body);
    const priv = await as(cookie).get(`/api/listings/${listing.id}/private`);
    expect(priv.body.data.privateDetails).toMatch(/J\. Doe/);
  });

  it('answers 404 to another user and leaves the listing unchanged', async () => {
    const { cookie: creator } = await makeUser();
    const { cookie: other } = await makeUser();
    const listing = await createListing(creator);

    const res = await as(other).patch(`/api/listings/${listing.id}`, { title: 'Hijacked title' });
    expect(res.status).toBe(404);
    expect((await Listing.findById(listing.id)).title).toBe('Black backpack');
  });

  it('answers 401 without a session', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const res = await as(null).patch(`/api/listings/${listing.id}`, { title: 'New title' });
    expect(res.status).toBe(401);
  });

  it('ignores createdBy, status, type and creatorSuspended (mass assignment, R-16)', async () => {
    const { user, cookie } = await makeUser();
    const { user: other } = await makeUser();
    const listing = await createListing(cookie);

    const res = await as(cookie).patch(`/api/listings/${listing.id}`, {
      title: 'Renamed backpack',
      createdBy: String(other._id),
      status: 'RECOVERED',
      type: 'LOST',
      creatorSuspended: true,
    });
    expect(res.status).toBe(200);

    const stored = await Listing.findById(listing.id).lean();
    expect(stored).toMatchObject({
      title: 'Renamed backpack',
      status: 'OPEN',
      type: 'FOUND',
      creatorSuspended: false,
    });
    expect(String(stored.createdBy)).toBe(String(user._id));
  });

  it('rejects a body with only non-editable fields, changing nothing', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const res = await as(cookie).patch(`/api/listings/${listing.id}`, { status: 'CLOSED' });
    expect(res.status).toBe(400);
    expect((await Listing.findById(listing.id)).status).toBe('OPEN');
  });

  it('validates edited fields', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const res = await as(cookie).patch(`/api/listings/${listing.id}`, {
      title: 'x',
      eventDate: day(-10),
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details.fields).sort()).toEqual(['eventDate', 'title']);
  });

  it('rejects private details on a LOST listing', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie, lostBody());
    const res = await as(cookie).patch(`/api/listings/${listing.id}`, {
      privateDetails: 'Some private text here',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.privateDetails).toBeDefined();
  });

  it('answers 409 once the listing is no longer OPEN', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    await as(cookie).post(`/api/listings/${listing.id}/close`, {});
    const res = await as(cookie).patch(`/api/listings/${listing.id}`, { title: 'Too late now' });
    expect(res.status).toBe(409);
  });

  it('answers 404 for a malformed id', async () => {
    const { cookie } = await makeUser();
    const res = await as(cookie).patch('/api/listings/abc', { title: 'New title' });
    expect(res.status).toBe(404);
  });
});

describe('closing and recovering (FR-14 to FR-16)', () => {
  it('closes an OPEN listing (the creator\'s "delete"), records activity, and hides it from Browse', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);

    const res = await as(cookie).post(`/api/listings/${listing.id}/close`, {
      reason: 'Handed to campus security',
    });
    expect(res.status).toBe(200);
    expect(res.body.data.listing).toMatchObject({
      status: 'CLOSED',
      closedReason: 'Handed to campus security',
      closedAt: expect.any(String),
    });
    expect((await as(cookie).get('/api/listings')).body.data.total).toBe(0);
    expect(await Listing.countDocuments()).toBe(1); // never hard-deleted (NFR-D5)
    expect(await ActivityLog.countDocuments({ action: 'LISTING_CLOSED' })).toBe(1);
  });

  it('answers 409 when closing twice and 404 to other users', async () => {
    const { cookie } = await makeUser();
    const { cookie: other } = await makeUser();
    const listing = await createListing(cookie);

    expect((await as(other).post(`/api/listings/${listing.id}/close`, {})).status).toBe(404);
    expect((await as(cookie).post(`/api/listings/${listing.id}/close`, {})).status).toBe(200);
    expect((await as(cookie).post(`/api/listings/${listing.id}/close`, {})).status).toBe(409);
  });

  it('requires a reason to close a CLAIMED listing (R-3)', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    // CLAIMED is normally reached by approving a claim (claims.test.js); set it directly here.
    await Listing.updateOne({ _id: listing.id }, { status: 'CLAIMED' });

    const missing = await as(cookie).post(`/api/listings/${listing.id}/close`, {});
    expect(missing.status).toBe(400);
    expect(missing.body.error.details.fields.reason).toBeDefined();

    const ok = await as(cookie).post(`/api/listings/${listing.id}/close`, {
      reason: 'Claimant never collected',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.listing.status).toBe('CLOSED');
  });

  it('marks an OPEN LOST listing recovered', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie, lostBody());
    const res = await as(cookie).post(`/api/listings/${listing.id}/recover`);
    expect(res.status).toBe(200);
    expect(res.body.data.listing.status).toBe('RECOVERED');
    expect(await ActivityLog.countDocuments({ action: 'LISTING_RECOVERED' })).toBe(1);
  });

  it('does not let an OPEN FOUND listing skip straight to recovered', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const res = await as(cookie).post(`/api/listings/${listing.id}/recover`);
    expect(res.status).toBe(409);
  });

  it('marks a CLAIMED FOUND listing recovered', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    await Listing.updateOne({ _id: listing.id }, { status: 'CLAIMED' });
    const res = await as(cookie).post(`/api/listings/${listing.id}/recover`);
    expect(res.status).toBe(200);
    expect(res.body.data.listing.status).toBe('RECOVERED');
  });

  it('lets only one of two simultaneous closes succeed', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const results = await Promise.all([
      as(cookie).post(`/api/listings/${listing.id}/close`, {}),
      as(cookie).post(`/api/listings/${listing.id}/close`, {}),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await ActivityLog.countDocuments({ action: 'LISTING_CLOSED' })).toBe(1);
  });

  it('has no DELETE endpoint: listings are never hard-deleted (NFR-D5)', async () => {
    const { cookie } = await makeUser();
    const listing = await createListing(cookie);
    const res = await request(app).delete(`/api/listings/${listing.id}`).set('Cookie', cookie);
    expect(res.status).toBe(404);
    expect(await Listing.countDocuments()).toBe(1);
  });
});

describe('rate limit on creating listings (IM-5)', () => {
  it('allows 20 creations per user per hour, then 429; other users are unaffected', async () => {
    const { cookie } = await makeUser();
    for (let i = 0; i < 20; i += 1) {
      await createListing(cookie, foundBody({ title: `Item ${i}` }));
    }
    const blocked = await as(cookie).post('/api/listings', foundBody());
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(await Listing.countDocuments()).toBe(20);

    const other = await makeUser();
    await createListing(other.cookie);
  });

  it('does not count rejected requests', async () => {
    const { cookie } = await makeUser();
    for (let i = 0; i < 25; i += 1) {
      const res = await as(cookie).post('/api/listings', foundBody({ title: '' }));
      expect(res.status).toBe(400);
    }
    await createListing(cookie);
  });
});

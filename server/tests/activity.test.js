import { describe, expect, it } from 'vitest';
import request from 'supertest';

import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { CLAIM_CREATE_RATE_LIMIT } from '../src/middleware/rateLimit.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/authCookie.js';
import { useTestDatabase } from './support/db.js';
import { testConfig } from './helpers.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config, {
  claimRateLimit: {
    perUser: { ...CLAIM_CREATE_RATE_LIMIT.perUser, limit: 10_000 },
    perIp: { ...CLAIM_CREATE_RATE_LIMIT.perIp, limit: 10_000 },
  },
});

const SECRET = 'Sticker of a cat on the back, lock screen shows a dog';
const CLAIM_TEXT = 'Blue case, crack in the top-left corner, wallpaper is my dog';
const HANDOVER = 'Collect from the library front desk, Mon-Fri 10-5';
const PRIVATE = [
  SECRET,
  CLAIM_TEXT,
  HANDOVER,
  'privateDetails',
  'identifyingDetails',
  'additionalInfo',
  'handoverInstructions',
  'rejectionNote',
];
const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

let count = 0;
async function makeUser(role = 'USER') {
  count += 1;
  const user = await User.create({
    name: `Person ${count}`,
    email: `activity${count}@example.edu`,
    passwordHash: 'not-a-real-hash',
    role,
  });
  return { user, cookie: `${AUTH_COOKIE_NAME}=${signAuthToken(user._id, config)}` };
}

const as = (cookie) => ({
  get: (url) => request(app).get(url).set('Cookie', cookie),
  post: (url, body) => request(app).post(url).set('Cookie', cookie).send(body),
  patch: (url, body) => request(app).patch(url).set('Cookie', cookie).send(body),
});

async function createListing(cookie, title = 'Black backpack') {
  const res = await as(cookie).post('/api/listings', {
    type: 'FOUND',
    title,
    description: 'Found near the library entrance',
    category: 'Bags',
    location: 'Library',
    eventDate: day(1),
    privateDetails: SECRET,
  });
  expect(res.status).toBe(201);
  return res.body.data.listing;
}

const claim = async (cookie, listingId) =>
  (await as(cookie).post(`/api/listings/${listingId}/claims`, { identifyingDetails: CLAIM_TEXT }))
    .body.data.claim;

/**
 * Finder edits the private details, two users claim, the finder approves one
 * (the other is rejected automatically). A stranger has a listing of their own.
 */
async function story() {
  const finder = await makeUser();
  const winner = await makeUser();
  const loser = await makeUser();
  const stranger = await makeUser();
  const listing = await createListing(finder.cookie);
  await as(finder.cookie).patch(`/api/listings/${listing.id}`, { privateDetails: `${SECRET}!` });
  const won = await claim(winner.cookie, listing.id);
  await claim(loser.cookie, listing.id);
  const approved = await as(finder.cookie).post(`/api/claims/${won.id}/approve`, {
    handoverInstructions: HANDOVER,
  });
  expect(approved.status).toBe(200);
  const own = await createListing(stranger.cookie, 'Red umbrella');
  return { finder, winner, loser, stranger, listing, own };
}

const feed = async (cookie, query = '') => {
  const res = await as(cookie).get(`/api/activity/mine${query}`);
  expect(res.status).toBe(200);
  return res.body.data;
};
const actions = (page) => page.items.map((e) => `${e.action}${e.isMine ? '*' : ''}`);

function expectNothingPrivate(body, ...people) {
  const json = JSON.stringify(body);
  for (const text of PRIVATE) expect(json).not.toContain(text);
  for (const { user } of people) {
    expect(json).not.toContain(user.id);
    expect(json).not.toContain(user.name);
    expect(json).not.toContain(user.email);
  }
}

describe('GET /api/activity/mine (FR-41, US-14)', () => {
  it('shows each user only what they did or took part in, newest first (* = isMine)', async () => {
    const { finder, winner, loser, stranger, listing, own } = await story();

    expect(actions(await feed(finder.cookie))).toEqual([
      'CLAIM_REJECTED*', // automatic rejection of the loser, caused by the approval
      'CLAIM_APPROVED*',
      'CLAIM_SUBMITTED',
      'CLAIM_SUBMITTED',
      'LISTING_UPDATED*',
      'LISTING_CREATED*',
    ]);
    expect(actions(await feed(winner.cookie))).toEqual(['CLAIM_APPROVED', 'CLAIM_SUBMITTED*']);
    expect(actions(await feed(loser.cookie))).toEqual(['CLAIM_REJECTED', 'CLAIM_SUBMITTED*']);

    const strangers = await feed(stranger.cookie);
    expect(actions(strangers)).toEqual(['LISTING_CREATED*']);
    expect(strangers.items[0].listing).toEqual({
      id: own.id,
      title: 'Red umbrella',
      type: 'FOUND',
    });
    expect(JSON.stringify(strangers)).not.toContain(listing.id);

    const loserFeed = await feed(loser.cookie);
    expect(loserFeed.items[0]).toMatchObject({ cause: 'ANOTHER_CLAIM_APPROVED', isMine: false });
  });

  it("doesn't reveal claimants to the finder, or anyone to anyone, and holds no private text", async () => {
    const { finder, winner, loser, stranger } = await story();
    const finderFeed = await feed(finder.cookie);
    expectNothingPrivate(finderFeed, winner, loser, stranger);
    expect(Object.keys(finderFeed.items[0]).sort()).toEqual(
      ['action', 'cause', 'changedFields', 'createdAt', 'id', 'isMine', 'listing'].sort(),
    );
    // The edit says that the private details changed, never the field name or text.
    const edit = finderFeed.items.find((e) => e.action === 'LISTING_UPDATED');
    expect(edit.changedFields).toEqual(['private details']);

    expectNothingPrivate(await feed(winner.cookie), finder, loser, stranger);
    expectNothingPrivate(await feed(loser.cookie), finder, winner, stranger);
  });

  it('paginates newest first without repeats', async () => {
    const { finder } = await story();
    const pages = [];
    for (const page of [1, 2, 3]) pages.push(await feed(finder.cookie, `?limit=2&page=${page}`));
    expect(pages.map((p) => p.items.length)).toEqual([2, 2, 2]);
    expect(pages[0]).toMatchObject({ total: 6, totalPages: 3, hasNextPage: true });
    const ids = pages.flatMap((p) => p.items.map((e) => e.id));
    expect(new Set(ids).size).toBe(6);
    const times = pages.flatMap((p) => p.items.map((e) => new Date(e.createdAt).getTime()));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect((await as(finder.cookie).get('/api/activity/mine?page=0')).status).toBe(400);
  });

  it('includes entries where the user is only the actor (an admin removal)', async () => {
    const admin = await makeUser('ADMIN');
    const finder = await makeUser();
    const listing = await createListing(finder.cookie);
    await as(admin.cookie).post(`/api/admin/listings/${listing.id}/remove`, { reason: 'Spam' });

    expect(actions(await feed(admin.cookie))).toEqual(['LISTING_REMOVED*']);
    expect(actions(await feed(finder.cookie))).toEqual(['LISTING_REMOVED', 'LISTING_CREATED*']);
    expectNothingPrivate(await feed(finder.cookie), admin);
  });

  it('needs a session', async () => {
    expect((await request(app).get('/api/activity/mine')).status).toBe(401);
  });
});

describe('GET /api/listings/:id/activity (FR-43)', () => {
  it("is the creator's timeline of that listing only", async () => {
    const { finder, winner, listing } = await story();
    const res = await as(finder.cookie).get(`/api/listings/${listing.id}/activity`);
    expect(res.status).toBe(200);
    expect(actions(res.body.data)).toEqual([
      'CLAIM_REJECTED*',
      'CLAIM_APPROVED*',
      'CLAIM_SUBMITTED',
      'CLAIM_SUBMITTED',
      'LISTING_UPDATED*',
      'LISTING_CREATED*',
    ]);
    expectNothingPrivate(res.body, winner);
  });

  it('answers 404 to everyone else, admins included, and for unknown ids', async () => {
    const { winner, stranger, listing } = await story();
    const admin = await makeUser('ADMIN');
    for (const { cookie } of [winner, stranger, admin]) {
      expect((await as(cookie).get(`/api/listings/${listing.id}/activity`)).status).toBe(404);
    }
    expect((await as(stranger.cookie).get('/api/listings/nope/activity')).status).toBe(404);
    expect(
      (await as(stranger.cookie).get('/api/listings/65a000000000000000000009/activity')).status,
    ).toBe(404);
  });
});

import { describe, expect, it } from 'vitest';
import request from 'supertest';

import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/authCookie.js';
import { useTestDatabase } from './support/db.js';
import { testConfig } from './helpers.js';

useTestDatabase();

const config = testConfig();
const app = createApp(config);
const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

let count = 0;
async function makeUser(role = 'USER') {
  count += 1;
  const user = await User.create({
    name: `Person ${count}`,
    email: `notify${count}@example.edu`,
    passwordHash: 'not-a-real-hash',
    role,
  });
  return { user, cookie: `${AUTH_COOKIE_NAME}=${signAuthToken(user._id, config)}` };
}

const as = (cookie) => ({
  get: (url) => request(app).get(url).set('Cookie', cookie),
  post: (url, body) =>
    request(app).post(url).set('Cookie', cookie).set('Origin', config.CLIENT_ORIGIN).send(body),
});

async function createListing(cookie) {
  const res = await as(cookie).post('/api/listings', {
    type: 'FOUND',
    title: 'Black backpack',
    description: 'Found near the library entrance',
    category: 'Bags',
    location: 'Library',
    eventDate: day(1),
    privateDetails: 'Sticker of a cat on the back',
  });
  expect(res.status).toBe(201);
  return res.body.data.listing;
}

const claim = async (cookie, listingId) => {
  const res = await as(cookie).post(`/api/listings/${listingId}/claims`, {
    identifyingDetails: 'Blue case, crack in the corner',
  });
  expect(res.status).toBe(201);
  return res.body.data.claim;
};

const counts = async (cookie) => {
  const res = await as(cookie).get('/api/notifications');
  expect(res.status).toBe(200);
  return res.body.data;
};
const seen = (cookie, section) => as(cookie).post(`/api/notifications/${section}/seen`);

describe('/api/notifications (header badges)', () => {
  it('needs a session', async () => {
    expect((await request(app).get('/api/notifications')).status).toBe(401);
    expect((await request(app).post('/api/notifications/reviews/seen')).status).toBe(401);
  });

  it('never counts what happened before the first check (already-seen items)', async () => {
    const finder = await makeUser();
    const claimant = await makeUser();
    const listing = await createListing(finder.cookie);
    await claim(claimant.cookie, listing.id); // before the finder ever saw a badge

    expect(await counts(finder.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });
    // ...and it doesn't come back on the next check either.
    expect(await counts(finder.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });

    const late = await makeUser();
    await claim(late.cookie, listing.id); // this one is new
    expect(await counts(finder.cookie)).toEqual({ reviews: 1, claims: 0, activity: 0 });
  });

  it('counts each new claim and decision once, until its page is opened', async () => {
    const finder = await makeUser();
    const owner = await makeUser();
    const other = await makeUser();
    const listing = await createListing(finder.cookie);
    for (const person of [finder, owner, other]) await counts(person.cookie); // first check

    const won = await claim(owner.cookie, listing.id);
    await claim(other.cookie, listing.id);
    // One badge per event: new claims are in "reviews", not also in "activity".
    expect(await counts(finder.cookie)).toEqual({ reviews: 2, claims: 0, activity: 0 });
    // A claimant's own claim is not news to them.
    expect(await counts(owner.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });

    // Opening "Claims to review" resets it to 0, and it stays 0.
    expect((await seen(finder.cookie, 'reviews')).status).toBe(204);
    expect(await counts(finder.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });
    expect(await counts(finder.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });

    // Approving decides both claims (one approved, one rejected automatically).
    const approved = await as(finder.cookie).post(`/api/claims/${won.id}/approve`, {
      handoverInstructions: 'Library front desk',
    });
    expect(approved.status).toBe(200);
    expect(await counts(finder.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });
    expect(await counts(owner.cookie)).toEqual({ reviews: 0, claims: 1, activity: 0 });
    expect(await counts(other.cookie)).toEqual({ reviews: 0, claims: 1, activity: 0 });

    await seen(owner.cookie, 'claims');
    expect(await counts(owner.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });
  });

  it('does not count a claim the claimant withdrew themselves, but tells the creator', async () => {
    const finder = await makeUser();
    const claimant = await makeUser();
    const listing = await createListing(finder.cookie);
    await counts(finder.cookie);
    await counts(claimant.cookie);
    const mine = await claim(claimant.cookie, listing.id);
    await seen(finder.cookie, 'reviews');

    expect((await as(claimant.cookie).post(`/api/claims/${mine.id}/withdraw`)).status).toBe(200);
    expect(await counts(claimant.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });
    expect(await counts(finder.cookie)).toEqual({ reviews: 0, claims: 0, activity: 1 });
    await seen(finder.cookie, 'activity');
    expect(await counts(finder.cookie)).toEqual({ reviews: 0, claims: 0, activity: 0 });
  });

  it("gives admins a count of other people's platform activity", async () => {
    const admin = await makeUser('ADMIN');
    const otherAdmin = await makeUser('ADMIN');
    const finder = await makeUser();
    await counts(admin.cookie);
    await counts(otherAdmin.cookie);
    await counts(finder.cookie);

    const listing = await createListing(finder.cookie);
    expect(await counts(admin.cookie)).toEqual({ admin: 1 });

    const removed = await as(admin.cookie).post(`/api/admin/listings/${listing.id}/remove`, {
      reason: 'Spam listing',
    });
    expect(removed.status).toBe(200);
    // Their own removal isn't news to the admin who did it, but is to the other.
    expect(await counts(admin.cookie)).toEqual({ admin: 1 });
    expect(await counts(otherAdmin.cookie)).toEqual({ admin: 2 });
    // ...and the finder hears their listing was removed.
    expect((await counts(finder.cookie)).activity).toBe(1);
    await seen(admin.cookie, 'admin');
    expect(await counts(admin.cookie)).toEqual({ admin: 0 });
  });

  it("refuses sections that aren't the caller's", async () => {
    const user = await makeUser();
    const admin = await makeUser('ADMIN');
    expect((await seen(user.cookie, 'admin')).status).toBe(404);
    expect((await seen(admin.cookie, 'reviews')).status).toBe(404);
    expect((await seen(user.cookie, '__proto__')).status).toBe(404);
    expect((await seen(user.cookie, 'constructor')).status).toBe(404);
  });
});

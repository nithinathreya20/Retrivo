import { describe, expect, it } from 'vitest';
import request from 'supertest';

import { createApp } from '../src/app.js';
import { useTestDatabase } from './support/db.js';
import { testConfig } from './helpers.js';

/**
 * The whole product journey in one test, through the real HTTP API with real
 * registration, login and cookies (docs/TESTING.md §2). Each user is a
 * Supertest agent, which keeps its own cookie like a browser does, and every
 * state-changing request carries the app's Origin header as a browser would.
 * The other test files cover each rule in depth; this one checks they fit
 * together.
 */
useTestDatabase();

const ORIGIN = 'http://localhost:5173';
const app = createApp(testConfig(), {
  authRateLimit: {
    login: { limit: 1000, windowMs: 60_000 },
    register: { limit: 1000, windowMs: 60_000 },
  },
});

const SECRET = 'Sticker of a cat on the back, lock screen shows a dog';
const TRUE_CLAIM = 'Blue case, crack in the top-left corner, wallpaper is a dog';
const WRONG_CLAIM = 'Red case with my initials engraved on the back cover';
const HANDOVER = 'Collect from the library front desk, Mon-Fri 10-5';

const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

async function registerUser(name, email) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .set('Origin', ORIGIN)
    .send({ name, email, password: 'correct horse 1' });
  expect(res.status).toBe(201);
  const send = (method) => (url, body) => agent[method](url).set('Origin', ORIGIN).send(body);
  return {
    agent,
    user: res.body.data.user,
    get: (url) => agent.get(url),
    post: send('post'),
    patch: send('patch'),
  };
}

describe('the full Retrivo workflow', () => {
  it('report → discover → claim → compare → approve → resolved, with privacy at every step', async () => {
    // 1. User A registers; the session cookie is HTTP-only and SameSite=Lax.
    const finder = await registerUser('Finder A', 'finder@example.edu');
    const me = await finder.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user).toEqual(finder.user);
    expect(JSON.stringify(me.body)).not.toMatch(/password/i);

    // A logs out and back in: the second session works the same.
    expect((await finder.post('/api/auth/logout')).status).toBe(204);
    expect((await finder.get('/api/auth/me')).status).toBe(401);
    const login = await finder.agent
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'finder@example.edu', password: 'correct horse 1' });
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(login.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);

    // 2. A reports a FOUND item with public and private details.
    const created = await finder.post('/api/listings', {
      type: 'FOUND',
      title: 'Black phone',
      description: 'Black phone found on a bench near the cafeteria',
      category: 'Electronics',
      location: 'Cafeteria',
      eventDate: yesterday,
      privateDetails: SECRET,
    });
    expect(created.status).toBe(201);
    const listingId = created.body.data.listing.id;

    // 3. User B (the owner) and user C (a wrong claimant) register.
    const owner = await registerUser('Owner B', 'owner@example.edu');
    const other = await registerUser('Other C', 'other@example.edu');

    // 4. B finds it with search and filters together. Nothing private is returned.
    const search = await owner.get(
      '/api/listings?q=phone&type=FOUND&category=Electronics&location=cafeteria',
    );
    expect(search.status).toBe(200);
    expect(search.body.data.items.map((item) => item.id)).toEqual([listingId]);
    const publicDetail = await owner.get(`/api/listings/${listingId}`);
    expect(publicDetail.body.data.viewer).toEqual({ isOwner: false, myClaim: null });
    for (const res of [search, publicDetail]) {
      expect(JSON.stringify(res.body)).not.toContain(SECRET);
      expect(JSON.stringify(res.body)).not.toContain('finder@example.edu');
    }
    expect((await owner.get(`/api/listings/${listingId}/private`)).status).toBe(404);

    // 5. B and C each submit a claim. A second claim from B is refused.
    const ownerClaim = await owner.post(`/api/listings/${listingId}/claims`, {
      identifyingDetails: TRUE_CLAIM,
    });
    expect(ownerClaim.status).toBe(201);
    expect(ownerClaim.body.data.claim.status).toBe('PENDING');
    const otherClaim = await other.post(`/api/listings/${listingId}/claims`, {
      identifyingDetails: WRONG_CLAIM,
    });
    expect(otherClaim.status).toBe(201);
    expect(
      (await owner.post(`/api/listings/${listingId}/claims`, { identifyingDetails: TRUE_CLAIM }))
        .status,
    ).toBe(409);
    // A claimant never sees the finder's private details or the other claim.
    const ownerView = await owner.get(`/api/claims/${ownerClaim.body.data.claim.id}`);
    expect(JSON.stringify(ownerView.body)).not.toContain(SECRET);
    expect(JSON.stringify(ownerView.body)).not.toContain(WRONG_CLAIM);
    expect((await owner.get(`/api/listings/${listingId}/claims`)).status).toBe(404);

    // 6. A sees both claims waiting, without claim text in the queue.
    const queue = await finder.get('/api/claims/to-review');
    expect(queue.body.data.total).toBe(2);
    expect(JSON.stringify(queue.body)).not.toContain(TRUE_CLAIM);

    // 7. On the listing, A sees the private details next to each claim, with no
    // names or emails while the claims are pending.
    const review = await finder.get(`/api/listings/${listingId}/claims`);
    expect(review.status).toBe(200);
    expect(review.body.data.privateDetails).toBe(SECRET);
    expect(review.body.data.claims.map((c) => c.identifyingDetails)).toEqual([
      TRUE_CLAIM,
      WRONG_CLAIM,
    ]);
    expect(JSON.stringify(review.body)).not.toMatch(/owner@example\.edu|other@example\.edu/);

    // Claimants can't decide, on their own claim or anyone else's.
    expect(
      (
        await owner.post(`/api/claims/${ownerClaim.body.data.claim.id}/approve`, {
          handoverInstructions: HANDOVER,
        })
      ).status,
    ).toBe(403);

    // 8. A approves B's claim.
    const approve = await finder.post(`/api/claims/${ownerClaim.body.data.claim.id}/approve`, {
      handoverInstructions: HANDOVER,
    });
    expect(approve.status).toBe(200);
    expect(approve.body.data.claim.status).toBe('APPROVED');

    // 9. The listing is Claimed: out of the default Browse, claims closed.
    const afterApprove = await finder.get(`/api/listings/${listingId}`);
    expect(afterApprove.body.data.listing.status).toBe('CLAIMED');
    expect((await owner.get('/api/listings?q=phone')).body.data.total).toBe(0);
    expect((await owner.get('/api/listings?q=phone&status=CLAIMED')).body.data.total).toBe(1);
    expect((await finder.get('/api/claims/to-review')).body.data.total).toBe(0);

    // B now sees the handover and the finder's contact; A sees B's contact.
    const ownerMine = await owner.get('/api/claims/mine');
    expect(ownerMine.body.data.items[0].handover).toEqual({
      instructions: HANDOVER,
      finder: { name: 'Finder A', email: 'finder@example.edu' },
    });
    const finderReview = await finder.get(`/api/listings/${listingId}/claims`);
    const approved = finderReview.body.data.claims.find((c) => c.status === 'APPROVED');
    expect(approved.claimant).toEqual({ name: 'Owner B', email: 'owner@example.edu' });

    // C was rejected automatically and sees no contact details.
    const otherMine = await other.get('/api/claims/mine');
    expect(otherMine.body.data.items[0]).toMatchObject({
      status: 'REJECTED',
      rejectionNote: 'Another claim was approved',
      handover: null,
    });
    expect(JSON.stringify(otherMine.body)).not.toMatch(/finder@example\.edu|Collect from/);

    // 10. After resolution nobody can claim it, and the losing claim can't be approved.
    const late = await registerUser('Late D', 'late@example.edu');
    const lateClaim = await late.post(`/api/listings/${listingId}/claims`, {
      identifyingDetails: TRUE_CLAIM,
    });
    expect(lateClaim.status).toBe(409);
    const secondApproval = await finder.post(
      `/api/claims/${otherClaim.body.data.claim.id}/approve`,
      { handoverInstructions: HANDOVER },
    );
    expect(secondApproval.status).toBe(409);
    expect(
      (
        await finder.post(`/api/claims/${ownerClaim.body.data.claim.id}/approve`, {
          handoverInstructions: HANDOVER,
        })
      ).status,
    ).toBe(409);

    // Handover done: A marks it recovered.
    const recover = await finder.post(`/api/listings/${listingId}/recover`);
    expect(recover.status).toBe(200);
    expect(recover.body.data.listing.status).toBe('RECOVERED');
    expect((await owner.get('/api/claims/mine')).body.data.items[0].handover).not.toBeNull();
  });

  it('LOST reports: create, edit, close, and My listings', async () => {
    const reporter = await registerUser('Reporter', 'reporter@example.edu');
    const stranger = await registerUser('Stranger', 'stranger@example.edu');

    const created = await reporter.post('/api/listings', {
      type: 'LOST',
      title: 'Blue bottle',
      description: 'Steel water bottle with a dent near the base',
      category: 'Water Bottles',
      location: 'Sports complex',
      eventDate: yesterday,
      privateDetails: 'should be dropped for LOST',
    });
    expect(created.status).toBe(201);
    const id = created.body.data.listing.id;
    expect((await reporter.get(`/api/listings/${id}/private`)).body.data.privateDetails).toBe(null);

    // A LOST notice can't be claimed; a finder reports a FOUND item instead.
    expect(
      (await stranger.post(`/api/listings/${id}/claims`, { identifyingDetails: TRUE_CLAIM }))
        .status,
    ).toBe(409);

    // Only the reporter can edit or close it; others get 404, as if it were hidden.
    expect((await stranger.patch(`/api/listings/${id}`, { title: 'Mine now' })).status).toBe(404);
    expect((await stranger.post(`/api/listings/${id}/close`, {})).status).toBe(404);
    const edit = await reporter.patch(`/api/listings/${id}`, {
      title: 'Blue steel bottle',
      createdBy: stranger.user.id,
      status: 'RECOVERED',
    });
    expect(edit.status).toBe(200);
    expect(edit.body.data.listing).toMatchObject({ title: 'Blue steel bottle', status: 'OPEN' });
    expect((await stranger.get(`/api/listings/${id}`)).body.data.viewer.isOwner).toBe(false);

    // Closing is the "delete": gone from Browse, still in My listings.
    const close = await reporter.post(`/api/listings/${id}/close`, { reason: 'Found it at home' });
    expect(close.status).toBe(200);
    expect((await stranger.get('/api/listings?q=bottle')).body.data.total).toBe(0);
    expect((await stranger.get(`/api/listings/${id}`)).status).toBe(404);
    const mine = await reporter.get('/api/listings/mine');
    expect(mine.body.data.items).toMatchObject([{ id, status: 'CLOSED' }]);
    expect((await reporter.post(`/api/listings/${id}/close`, {})).status).toBe(409);
  });

  it('protected endpoints refuse a missing, forged or foreign-origin session', async () => {
    expect((await request(app).get('/api/listings')).status).toBe(401);
    expect((await request(app).get('/api/claims/mine')).status).toBe(401);
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', 'retrivo_session=forged.token.value'))
        .status,
    ).toBe(401);

    const user = await registerUser('Origin User', 'origin@example.edu');
    const crossSite = await user.agent
      .post('/api/listings')
      .set('Origin', 'http://evil.example')
      .send({});
    expect(crossSite.status).toBe(403);
    expect(crossSite.body.error.code).toBe('BAD_ORIGIN');
  });
});

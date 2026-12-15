import { describe, expect, it, vi, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { createRequireAuth, requireRole } from '../src/middleware/auth.js';
import { createErrorHandler } from '../src/middleware/errorHandler.js';
import { AUTH_COOKIE_NAME, signAuthToken } from '../src/utils/authCookie.js';
import { hashPassword } from '../src/services/auth.service.js';
import { useTestDatabase } from './support/db.js';
import { authCookieFrom, rawSetCookie, testConfig } from './helpers.js';

useTestDatabase();

const config = testConfig();
const NO_LIMIT = {
  authRateLimit: {
    login: { limit: 1000, windowMs: 60_000 },
    register: { limit: 1000, windowMs: 60_000 },
  },
};
const app = createApp(config, NO_LIMIT);

const alice = { name: 'Alice Student', email: 'alice@example.edu', password: 'correct-horse-1' };

function register(body = alice, target = app) {
  return request(target).post('/api/auth/register').send(body);
}

async function registerAndGetCookie(body = alice) {
  const res = await register(body);
  expect(res.status).toBe(201);
  return authCookieFrom(res);
}

function me(cookie) {
  const req = request(app).get('/api/auth/me');
  return cookie ? req.set('Cookie', cookie) : req;
}

afterEach(() => vi.restoreAllMocks());

describe('POST /api/auth/register', () => {
  it('creates a USER, logs them in with an HTTP-only cookie and returns a safe profile', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      data: {
        user: {
          id: expect.any(String),
          name: 'Alice Student',
          email: 'alice@example.edu',
          role: 'USER',
          createdAt: expect.any(String),
        },
      },
    });

    const cookie = rawSetCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).toMatch(/Max-Age=86400/);
    expect(cookie).not.toMatch(/Secure/i); // only in production

    // US-01 AC5: neither the hash nor the token appears in the body.
    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/passwordHash|\$2b\$/);
    expect(body).not.toContain(authCookieFrom(res).split('=')[1]);
  });

  it('stores a bcrypt hash at cost 12, never the plain password', async () => {
    await register();
    const stored = await User.findOne({ email: alice.email }).select('+passwordHash').lean();

    expect(stored.passwordHash).not.toBe(alice.password);
    expect(stored.passwordHash).toMatch(/^\$2b\$12\$/);
    expect(await bcrypt.compare(alice.password, stored.passwordHash)).toBe(true);
  });

  it('does not load the password hash by default', async () => {
    await register();
    const user = await User.findOne({ email: alice.email }).lean();
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('ignores a role (and any other unknown field) in the request (FR-06)', async () => {
    const res = await register({ ...alice, role: 'ADMIN', status: 'SUSPENDED' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('USER');

    const stored = await User.findOne({ email: alice.email }).lean();
    expect(stored.role).toBe('USER');
    expect(stored.status).toBe('ACTIVE');
  });

  it('normalizes the email to lowercase and trims it', async () => {
    const res = await register({ ...alice, email: '  Alice@Example.EDU ' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('alice@example.edu');
  });

  it('rejects a duplicate email, whatever its case, with 409 EMAIL_TAKEN', async () => {
    await register();
    const res = await register({ ...alice, name: 'Someone Else', email: 'ALICE@example.edu' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(res.body.error.message).toBe('Email is already registered');
    expect(res.body.error.details.fields.email).toBeDefined();
    expect(authCookieFrom(res)).toBeUndefined();
    expect(await User.countDocuments()).toBe(1);
  });

  it('rejects an invalid email with a field error', async () => {
    const res = await register({ ...alice, email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields.email).toBe('Enter a valid email address');
  });

  it.each([
    ['short1', 'at least 8 characters'],
    ['onlyletters', 'contain a number'],
    ['12345678', 'contain a letter'],
    [`a1${'x'.repeat(71)}`, 'too long'],
  ])('rejects the weak or invalid password %j with a field error', async (password, message) => {
    const res = await register({ ...alice, password });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.password).toContain(message);
  });

  it('reports every invalid field at once', async () => {
    const res = await register({ name: 'A', email: 'x', password: 'y' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details.fields).sort()).toEqual([
      'email',
      'name',
      'password',
    ]);
  });

  it('rejects a non-object body and wrong types', async () => {
    const res = await register({ name: { $gt: '' }, email: ['a@b.c'], password: 12345678 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  describe('with ALLOWED_EMAIL_DOMAIN=college.edu (FR-08, US-01 AC6)', () => {
    const campusApp = createApp(testConfig({ ALLOWED_EMAIL_DOMAIN: 'college.edu' }), NO_LIMIT);

    it.each(['a@college.edu', 'b@COLLEGE.EDU'])('accepts %s', async (email) => {
      const res = await register({ ...alice, email }, campusApp);
      expect(res.status).toBe(201);
    });

    it.each(['a@gmail.com', 'a@evil-college.edu', 'a@sub.college.edu', 'a@college.edu.evil.com'])(
      'rejects %s with a field error on email',
      async (email) => {
        const res = await register({ ...alice, email }, campusApp);
        expect(res.status).toBe(400);
        expect(res.body.error.details.fields.email).toBe('Use your @college.edu email address');
      },
    );
  });
});

describe('POST /api/auth/login', () => {
  it('sets the auth cookie and returns the profile for correct credentials', async () => {
    await register();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ALICE@example.edu', password: alice.password });

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ email: alice.email, role: 'USER' });
    expect(rawSetCookie(res)).toMatch(/HttpOnly/i);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|token/i);
  });

  it('returns the same 401 for a wrong password and an unknown email (FR-05)', async () => {
    await register();
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'wrong-password-1' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.edu', password: alice.password });

    for (const res of [wrongPassword, unknownEmail]) {
      expect(res.status).toBe(401);
      expect(res.body.error).toEqual({
        code: 'UNAUTHORIZED',
        message: 'Invalid email or password',
      });
      expect(authCookieFrom(res)).toBeUndefined();
    }
  });

  it('runs exactly one bcrypt comparison whether or not the email exists (R-14)', async () => {
    await register();
    const compare = vi.spyOn(bcrypt, 'compare');

    await request(app).post('/api/auth/login').send({ email: 'nobody@example.edu', password: 'x' });
    expect(compare).toHaveBeenCalledTimes(1);
    expect(compare.mock.calls[0][1]).toMatch(/^\$2b\$12\$/); // the dummy hash

    compare.mockClear();
    await request(app).post('/api/auth/login').send({ email: alice.email, password: 'x' });
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it('rejects a missing password with a field error', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: alice.email });
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields.password).toBe('Password is required');
  });

  it('blocks a suspended user with 403 ACCOUNT_SUSPENDED, but only with the right password', async () => {
    await register();
    await User.updateOne({ email: alice.email }, { status: 'SUSPENDED', suspendedReason: 'spam' });

    const right = await request(app).post('/api/auth/login').send(alice);
    expect(right.status).toBe(403);
    expect(right.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(JSON.stringify(right.body)).not.toContain('spam');
    expect(authCookieFrom(right)).toBeUndefined();

    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ ...alice, password: 'nope-nope-1' });
    expect(wrong.status).toBe(401);
  });
});

// These run many real bcrypt operations (cost 12), which can exceed the default
// 5 s timeout on a loaded machine.
describe('auth rate limiting (NFR-S7, US-02 AC4)', { timeout: 30_000 }, () => {
  it('returns 429 RATE_LIMITED after 10 failed logins in 15 minutes', async () => {
    const limitedApp = createApp(config); // default limits
    const attempt = () =>
      request(limitedApp)
        .post('/api/auth/login')
        .send({ email: 'x@example.edu', password: 'wrong' });

    for (let i = 0; i < 10; i += 1) expect((await attempt()).status).toBe(401);
    const res = await attempt();
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('does not count successful logins (AU-3)', async () => {
    const limitedApp = createApp(config);
    await request(limitedApp).post('/api/auth/register').send(alice);
    const login = (password) =>
      request(limitedApp).post('/api/auth/login').send({ email: alice.email, password });

    for (let i = 0; i < 15; i += 1) expect((await login(alice.password)).status).toBe(200);
    // The failure allowance is still untouched: 10 failures pass, the 11th is limited.
    for (let i = 0; i < 10; i += 1) expect((await login('wrong-pass-1')).status).toBe(401);
    expect((await login('wrong-pass-1')).status).toBe(429);
  });

  it('keeps separate counters for register and login (AU-3)', async () => {
    const limitedApp = createApp(config);
    const register = (i) =>
      request(limitedApp)
        .post('/api/auth/register')
        .send({ ...alice, email: `student${i}@example.edu` });

    for (let i = 0; i < 10; i += 1) expect((await register(i)).status).toBe(201);
    const blocked = await register(10);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');

    // Registration is exhausted, but logging in still works.
    const login = await request(limitedApp)
      .post('/api/auth/login')
      .send({ email: 'student0@example.edu', password: alice.password });
    expect(login.status).toBe(200);
  });
});

describe('POST /api/auth/logout', () => {
  it('clears the cookie with the same flags it was set with', async () => {
    const cookie = await registerAndGetCookie();
    const res = await request(app).post('/api/auth/logout').set('Cookie', cookie);

    expect(res.status).toBe(204);
    const cleared = rawSetCookie(res);
    expect(cleared).toMatch(new RegExp(`^${AUTH_COOKIE_NAME}=;`));
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(cleared).toMatch(/HttpOnly/i);
    expect(cleared).toMatch(/SameSite=Lax/i);
    expect(cleared).toMatch(/Path=\//);
  });

  it('succeeds without a session, so a stale cookie can always be cleared', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(204);
  });

  it('leaves the browser with no session: /me then returns 401 (US-03)', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send(alice).expect(201);
    await agent.get('/api/auth/me').expect(200);
    await agent.post('/api/auth/logout').expect(204);
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the current user from the cookie', async () => {
    const cookie = await registerAndGetCookie();
    const res = await me(cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({
      name: alice.name,
      email: alice.email,
      role: 'USER',
    });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('returns 401 UNAUTHORIZED without a cookie', async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('ignores a token sent as a Bearer header: only the cookie counts', async () => {
    const cookie = await registerAndGetCookie();
    const token = cookie.split('=')[1];
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it.each([
    ['a malformed token', () => 'not-a-jwt'],
    ['a token signed with another secret', (id) => jwt.sign({}, 'x'.repeat(40), { subject: id })],
    ['an unsigned "alg: none" token', (id) => jwt.sign({ sub: id }, null, { algorithm: 'none' })],
    ['a token whose subject is not an id', () => signAuthToken('not-an-object-id', config)],
  ])('rejects %s with 401 and clears the cookie', async (_label, makeToken) => {
    const id = String((await User.create({ ...alice, passwordHash: 'x' }))._id);
    const res = await me(`${AUTH_COOKIE_NAME}=${makeToken(id)}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(rawSetCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('rejects an expired token with 401 and a "session expired" message', async () => {
    const user = await User.create({ ...alice, passwordHash: 'x' });
    const expired = jwt.sign(
      { sub: String(user._id), exp: Math.floor(Date.now() / 1000) - 60 },
      config.JWT_SECRET,
      { algorithm: 'HS256' },
    );
    const res = await me(`${AUTH_COOKIE_NAME}=${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/expired/i);
  });

  it('rejects a valid token for a user that no longer exists', async () => {
    const cookie = await registerAndGetCookie();
    await User.deleteMany({});
    expect((await me(cookie)).status).toBe(401);
  });

  it('stops an existing session on the next request after suspension (FR-09)', async () => {
    const cookie = await registerAndGetCookie();
    await User.updateOne({ email: alice.email }, { status: 'SUSPENDED' });
    const res = await me(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('requireRole', () => {
  // No admin endpoints exist yet (admin phase), so mount a probe route that
  // uses the real middleware chain.
  const probe = express();
  probe.use(cookieParser());
  probe.get('/admin-only', createRequireAuth(config), requireRole('ADMIN'), (req, res) =>
    res.json({ data: { ok: true } }),
  );
  probe.use(createErrorHandler(config));

  async function userCookie(role) {
    const user = await User.create({
      name: `${role} user`,
      email: `${role.toLowerCase()}@example.edu`,
      passwordHash: await hashPassword('irrelevant-1'),
      role,
    });
    return `${AUTH_COOKIE_NAME}=${signAuthToken(user._id, config)}`;
  }

  it('lets an ADMIN through', async () => {
    const res = await request(probe)
      .get('/admin-only')
      .set('Cookie', await userCookie('ADMIN'));
    expect(res.status).toBe(200);
  });

  it('answers 403 FORBIDDEN to a USER, without logging them out (R-8)', async () => {
    const res = await request(probe)
      .get('/admin-only')
      .set('Cookie', await userCookie('USER'));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(rawSetCookie(res)).toBeUndefined();
  });

  it('answers 401 when there is no session', async () => {
    expect((await request(probe).get('/admin-only')).status).toBe(401);
  });

  it('uses the role from the database, not from the token', async () => {
    const cookie = await userCookie('USER');
    await User.updateOne({ email: 'user@example.edu' }, { role: 'ADMIN' });
    expect((await request(probe).get('/admin-only').set('Cookie', cookie)).status).toBe(200);
  });
});

describe('origin check (NFR-S11, R-15)', () => {
  it('rejects a state-changing request from another origin with 403 BAD_ORIGIN', async () => {
    const res = await register().set('Origin', 'http://evil.example');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('BAD_ORIGIN');
    expect(await User.countDocuments()).toBe(0);
  });

  it('allows the configured origin and requests with no Origin header', async () => {
    expect((await register().set('Origin', 'http://localhost:5173')).status).toBe(201);
    expect((await register({ ...alice, email: 'b@example.edu' })).status).toBe(201);
  });

  it('does not apply to safe methods', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://evil.example');
    expect(res.status).toBe(200);
  });
});

describe('GET /api/reference', () => {
  it('returns the configured categories and (empty) location suggestions', async () => {
    const res = await request(app).get('/api/reference');
    expect(res.status).toBe(200);
    expect(res.body.data.categories).toHaveLength(10);
    expect(res.body.data.categories).toContain('Electronics');
    expect(res.body.data.locationSuggestions).toEqual([]);
  });
});

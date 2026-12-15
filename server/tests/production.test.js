import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { useTestDatabase } from './support/db.js';
import { rawSetCookie, testConfig } from './helpers.js';

/**
 * The same app with NODE_ENV=production: what a deployment would run. The
 * development defaults are checked in auth.test.js and app.test.js.
 */
useTestDatabase();

const ORIGIN = 'https://retrivo.example.edu';
const app = createApp(testConfig({ NODE_ENV: 'production', CLIENT_ORIGIN: ORIGIN }));
const account = { name: 'Prod User', email: 'prod@example.edu', password: 'correct horse 1' };

afterEach(() => vi.restoreAllMocks());

describe('production settings', () => {
  it('sets the session cookie HttpOnly, SameSite=Lax and Secure', async () => {
    const res = await request(app).post('/api/auth/register').set('Origin', ORIGIN).send(account);
    expect(res.status).toBe(201);
    const cookie = rawSetCookie(res);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Secure/);
  });

  it('clears the cookie with the same flags on logout, so the browser really drops it', async () => {
    const res = await request(app).post('/api/auth/logout').set('Origin', ORIGIN);
    expect(res.status).toBe(204);
    expect(rawSetCookie(res)).toMatch(/Secure/);
    expect(rawSetCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('allows only the configured origin, for CORS and for state-changing requests', async () => {
    const cors = await request(app).get('/api/health').set('Origin', ORIGIN);
    expect(cors.headers['access-control-allow-origin']).toBe(ORIGIN);
    const local = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send(account);
    expect(local.status).toBe(403);
    expect(local.body.error.code).toBe('BAD_ORIGIN');
  });

  it('hides the message of an unexpected error behind a generic 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(User, 'findOne').mockImplementation(() => {
      throw new Error('internal detail: collection users on shard-07');
    });
    const res = await request(app).post('/api/auth/login').set('Origin', ORIGIN).send(account);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
  });

  it('sends the helmet security headers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=/);
    expect(res.headers['content-security-policy']).toMatch(/default-src 'self'/);
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

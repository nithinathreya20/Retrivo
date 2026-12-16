import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { authCookieFrom, testConfig } from './helpers.js';

/**
 * A real outage: the database stops while the API keeps running. Users get a
 * retryable 503 with a plain message, never a 500 or the driver's message
 * (which names hosts and ports), and the health check stops saying "ok".
 */
const app = createApp(testConfig(), {
  authRateLimit: {
    login: { limit: 1000, windowMs: 60_000 },
    register: { limit: 1000, windowMs: 60_000 },
  },
});
let replSet;
let cookie;
let errorLog;

beforeEach(() => {
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
});

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  // Short selection timeout so each request gives up in about a second.
  await mongoose.connect(replSet.getUri('retrivo-outage'), { serverSelectionTimeoutMS: 1000 });
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Outage User', email: 'outage@example.edu', password: 'correct horse 1' });
  cookie = authCookieFrom(res);
  expect((await request(app).get('/api/health')).status).toBe(200);
  await replSet.stop();
  // The driver notices the shutdown asynchronously; wait until Mongoose does,
  // or the first health check can still see "connected".
  await vi.waitFor(() => expect(mongoose.connection.readyState).not.toBe(1), {
    timeout: 30_000,
    interval: 100,
  });
}, 120_000);

afterEach(() => errorLog.mockRestore());

afterAll(async () => {
  await mongoose.disconnect();
});

describe('when the database goes down', () => {
  it('reports 503 from the health check', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });

  it.each([
    ['GET /api/auth/me (authentication)', (agent) => agent.get('/api/auth/me')],
    ['GET /api/listings (browse)', (agent) => agent.get('/api/listings')],
    [
      'POST /api/auth/login',
      () =>
        request(app)
          .post('/api/auth/login')
          .send({ email: 'outage@example.edu', password: 'correct horse 1' }),
    ],
  ])('%s answers 503 without internal details', async (_label, send) => {
    const res = await send({
      get: (path) => request(app).get(path).set('Cookie', cookie),
    });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Retrivo is temporarily unavailable. Please try again in a moment.',
      },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/ECONNREFUSED|127\.0\.0\.1|Mongo/);
    // Logged as one line, not a stack trace, so an outage doesn't flood the log.
    const lines = errorLog.mock.calls.map((args) => String(args[0]));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((line) => line.startsWith('Database unavailable: '))).toBe(true);
  });
});

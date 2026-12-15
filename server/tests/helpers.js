import { loadEnv } from '../src/config/env.js';
import { AUTH_COOKIE_NAME } from '../src/utils/authCookie.js';

/** A valid test config. Individual tests can override fields. */
export function testConfig(overrides = {}) {
  return loadEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/retrivo-test',
    JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
    CLIENT_ORIGIN: 'http://localhost:5173',
    ...overrides,
  });
}

/** Extracts the auth cookie (name=value) from a response's Set-Cookie headers. */
export function authCookieFrom(res) {
  const header = (res.headers['set-cookie'] ?? []).find((c) =>
    c.startsWith(`${AUTH_COOKIE_NAME}=`),
  );
  return header?.split(';')[0];
}

export function rawSetCookie(res) {
  return (res.headers['set-cookie'] ?? []).find((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`));
}

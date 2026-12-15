import { loadEnv } from '../src/config/env.js';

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

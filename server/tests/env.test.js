import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const valid = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/retrivo',
  JWT_SECRET: 'x'.repeat(32),
};

describe('loadEnv', () => {
  it('applies defaults for optional values', () => {
    const env = loadEnv(valid);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(5000);
    expect(env.JWT_EXPIRES_IN).toBe('1d');
    expect(env.CLIENT_ORIGIN).toBe('http://localhost:5173');
    expect(env.isProduction).toBe(false);
  });

  it('treats an empty ALLOWED_EMAIL_DOMAIN as unset', () => {
    expect(loadEnv({ ...valid, ALLOWED_EMAIL_DOMAIN: '' }).ALLOWED_EMAIL_DOMAIN).toBeUndefined();
  });

  it('leaves TRUST_PROXY unset by default and parses a hop count', () => {
    expect(loadEnv(valid).TRUST_PROXY).toBeUndefined();
    expect(loadEnv({ ...valid, TRUST_PROXY: '' }).TRUST_PROXY).toBeUndefined();
    expect(loadEnv({ ...valid, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(() => loadEnv({ ...valid, TRUST_PROXY: 'yes' })).toThrow(/TRUST_PROXY/);
  });

  it('rejects a missing MONGODB_URI', () => {
    expect(() => loadEnv({ JWT_SECRET: valid.JWT_SECRET })).toThrow(/MONGODB_URI/);
  });

  it('rejects a JWT_SECRET shorter than 32 characters', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('lists every problem at once', () => {
    expect(() => loadEnv({})).toThrow(/MONGODB_URI[\s\S]*JWT_SECRET|JWT_SECRET[\s\S]*MONGODB_URI/);
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(loadEnv(valid))).toBe(true);
  });
});

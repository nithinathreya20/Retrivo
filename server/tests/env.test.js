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

  it('rejects the JWT_SECRET placeholder published in the old .env.example (AU-1)', () => {
    expect(() =>
      loadEnv({ ...valid, JWT_SECRET: 'replace-with-at-least-32-random-characters' }),
    ).toThrow(/published example value/);
    expect(() =>
      loadEnv({ ...valid, JWT_SECRET: 'replace-with-something-else-but-still-long' }),
    ).toThrow(/published example value/);
  });

  it('rejects the empty JWT_SECRET that .env.example ships with', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
  });

  it('rejects a JWT_SECRET shorter than 32 characters', () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('lists every problem at once', () => {
    expect(() => loadEnv({})).toThrow(/MONGODB_URI[\s\S]*JWT_SECRET|JWT_SECRET[\s\S]*MONGODB_URI/);
  });

  it('normalizes ALLOWED_EMAIL_DOMAIN and rejects values that are not domains', () => {
    expect(loadEnv({ ...valid, ALLOWED_EMAIL_DOMAIN: ' @College.EDU ' }).ALLOWED_EMAIL_DOMAIN).toBe(
      'college.edu',
    );
    expect(() => loadEnv({ ...valid, ALLOWED_EMAIL_DOMAIN: 'not a domain' })).toThrow(
      /ALLOWED_EMAIL_DOMAIN/,
    );
  });

  it('derives the cookie lifetime from JWT_EXPIRES_IN and rejects other formats', () => {
    expect(loadEnv(valid).JWT_EXPIRES_MS).toBe(86_400_000);
    expect(loadEnv({ ...valid, JWT_EXPIRES_IN: '15m' }).JWT_EXPIRES_MS).toBe(900_000);
    expect(() => loadEnv({ ...valid, JWT_EXPIRES_IN: '1 day' })).toThrow(/JWT_EXPIRES_IN/);
    expect(() => loadEnv({ ...valid, JWT_EXPIRES_IN: '0h' })).toThrow(/JWT_EXPIRES_IN/);
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(loadEnv(valid))).toBe(true);
  });
});

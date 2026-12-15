import { z } from 'zod';

const emptyToUndefined = (value) => (value === '' ? undefined : value);

// Example secrets that were ever published in this repo (.env.example). A copied
// example must never start the server: anyone could forge sessions with it (AU-1).
const PUBLISHED_PLACEHOLDER_SECRETS = new Set(['replace-with-at-least-32-random-characters']);

const DURATION_UNITS_MS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** Parses durations like "15m", "12h" or "1d" into milliseconds. */
export function durationToMs(value) {
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) throw new Error(`Invalid duration: ${value}`);
  return Number(match[1]) * DURATION_UNITS_MS[match[2]];
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z
    .string({ error: 'JWT_SECRET is required' })
    .min(32, 'JWT_SECRET must be at least 32 characters')
    .refine(
      (value) => !PUBLISHED_PLACEHOLDER_SECRETS.has(value) && !/^replace-with/i.test(value),
      'JWT_SECRET is the published example value; generate your own (see .env.example)',
    ),
  // One number and a unit (s, m, h, d). The same value sets the JWT expiry and
  // the cookie lifetime, so the two can never drift apart.
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^[1-9]\d*[smhd]$/, 'JWT_EXPIRES_IN must look like 15m, 12h or 1d')
    .default('1d'),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  // Optional campus email domain, e.g. "college.edu". Unset = any domain (FR-08).
  ALLOWED_EMAIL_DOMAIN: z.preprocess(
    (value) =>
      typeof value === 'string'
        ? emptyToUndefined(value.trim().replace(/^@/, '').toLowerCase())
        : value,
    z
      .string()
      .regex(
        /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/,
        'ALLOWED_EMAIL_DOMAIN must be a domain such as college.edu',
      )
      .optional(),
  ),
  // Number of trusted proxy hops in front of Express. Unset = trust none (NFR-S12).
  TRUST_PROXY: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).optional()),
});

/**
 * Validates environment variables. Throws one readable error listing every
 * problem, so the server refuses to start with bad config (NFR-M2).
 */
export function loadEnv(source = process.env) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  const data = result.data;
  return Object.freeze({
    ...data,
    isProduction: data.NODE_ENV === 'production',
    JWT_EXPIRES_MS: durationToMs(data.JWT_EXPIRES_IN),
  });
}

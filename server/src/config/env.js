import { z } from 'zod';

const emptyToUndefined = (value) => (value === '' ? undefined : value);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('1d'),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  ALLOWED_EMAIL_DOMAIN: z.preprocess(emptyToUndefined, z.string().optional()),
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
  return Object.freeze({ ...result.data, isProduction: result.data.NODE_ENV === 'production' });
}

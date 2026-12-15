import { z } from 'zod';

const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .max(254, 'Email is too long')
  .pipe(z.email({ error: 'Enter a valid email address' }));

/**
 * FR-01 / US-01 AC3: 8+ characters with at least one letter and one number.
 * bcrypt only uses the first 72 bytes, so longer passwords are rejected rather
 * than silently truncated.
 */
export const passwordSchema = z
  .string({ error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Password is too long')
  .refine((value) => /[A-Za-z]/.test(value), 'Password must contain a letter')
  .refine((value) => /\d/.test(value), 'Password must contain a number');

export const nameSchema = z
  .string({ error: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(60, 'Name must be at most 60 characters');

/**
 * Registration. `role` and any other extra keys are stripped by Zod, so a
 * request can never choose its own role (FR-06). When a campus domain is
 * configured, the email's domain must match it exactly (FR-08, A11).
 */
export function registerSchema(allowedEmailDomain) {
  return z.object({
    name: nameSchema,
    email: allowedEmailDomain
      ? email.refine(
          (value) => value.slice(value.lastIndexOf('@') + 1) === allowedEmailDomain,
          `Use your @${allowedEmailDomain} email address`,
        )
      : email,
    password: passwordSchema,
  });
}

/** Login only checks shape; whether the credentials are right is a generic 401 (FR-05). */
export const loginSchema = z.object({
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .min(1, 'Email is required')
    .max(254),
  password: z.string({ error: 'Password is required' }).min(1, 'Password is required').max(200),
});

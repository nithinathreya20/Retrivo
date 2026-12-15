import { z } from 'zod';
import { User } from '../models/User.js';
import { hashPassword } from './auth.service.js';
import { nameSchema, passwordSchema, registerSchema } from '../validators/auth.schemas.js';
import { zodIssuesToFields } from '../middleware/validate.js';

const adminInputSchema = z.object({
  name: nameSchema,
  // Same email rules as registration, but the campus-domain restriction does
  // not apply: staff accounts may use another domain.
  email: registerSchema(undefined).shape.email,
  password: passwordSchema,
});

/**
 * Creates the admin account, the only way an ADMIN can exist (FR-07, NFR-S13).
 * Runs from the command line with server access, never over HTTP.
 * - Validates with the registration rules.
 * - Refuses to touch an existing account unless force is true; with force it
 *   resets that account's name and password and makes it an ACTIVE ADMIN.
 * Returns { action: 'created' | 'updated', email }. Never returns the password.
 */
export async function seedAdmin({ name, email, password, force = false }) {
  const parsed = adminInputSchema.safeParse({ name, email, password });
  if (!parsed.success) {
    const problems = Object.entries(zodIssuesToFields(parsed.error.issues))
      .map(([field, message]) => `ADMIN_${field.toUpperCase()}: ${message}`)
      .join('; ');
    throw new Error(`Invalid admin settings: ${problems}`);
  }
  const input = parsed.data;
  const passwordHash = await hashPassword(input.password);

  const existing = await User.findOne({ email: input.email });
  if (existing && !force) {
    throw new Error(
      `A user with email ${input.email} already exists. Re-run with --force to reset it as an admin.`,
    );
  }
  if (existing) {
    existing.set({ name: input.name, passwordHash, role: 'ADMIN', status: 'ACTIVE' });
    existing.suspendedReason = undefined;
    await existing.save();
    return { action: 'updated', email: input.email };
  }
  await User.create({ name: input.name, email: input.email, passwordHash, role: 'ADMIN' });
  return { action: 'created', email: input.email };
}

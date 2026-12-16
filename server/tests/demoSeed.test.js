import { describe, expect, it } from 'vitest';

import { seedDemo } from '../src/services/demoSeed.service.js';
import { User } from '../src/models/User.js';
import { Listing } from '../src/models/Listing.js';
import { Claim } from '../src/models/Claim.js';
import { ActivityLog } from '../src/models/ActivityLog.js';
import { useTestDatabase } from './support/db.js';

useTestDatabase();

const PASSWORD = 'Demo-pass-2026';

describe('seedDemo (DOC-1)', () => {
  it('creates three USER accounts, six listings, a pending and an approved claim', async () => {
    const result = await seedDemo({ password: PASSWORD });
    expect(result.emails).toEqual([
      'demo.finder@example.edu',
      'demo.owner@example.edu',
      'demo.student@example.edu',
    ]);

    const users = await User.find().select('+passwordHash').lean();
    expect(users).toHaveLength(3);
    expect(users.every((u) => u.role === 'USER')).toBe(true);
    expect(users.every((u) => u.passwordHash.startsWith('$2'))).toBe(true);
    expect(JSON.stringify(users)).not.toContain(PASSWORD);

    expect(await Listing.countDocuments()).toBe(6);
    expect(await Listing.countDocuments({ status: 'CLAIMED' })).toBe(1);
    expect((await Claim.find().lean()).map((c) => c.status).sort()).toEqual([
      'APPROVED',
      'PENDING',
    ]);
    expect(await ActivityLog.countDocuments({ action: 'CLAIM_APPROVED' })).toBe(1);
  });

  it('uses the campus domain when one is configured', async () => {
    const result = await seedDemo({ password: PASSWORD, emailDomain: 'college.edu' });
    expect(result.emails.every((email) => email.endsWith('@college.edu'))).toBe(true);
  });

  it('refuses to run twice, and changes nothing the second time', async () => {
    await seedDemo({ password: PASSWORD });
    await expect(seedDemo({ password: PASSWORD })).rejects.toThrow(/already exist/);
    expect(await User.countDocuments()).toBe(3);
    expect(await Listing.countDocuments()).toBe(6);
  });

  it('rejects a weak or missing password without creating anything', async () => {
    await expect(seedDemo({ password: 'short' })).rejects.toThrow(/DEMO_PASSWORD/);
    await expect(seedDemo({ password: undefined })).rejects.toThrow(/DEMO_PASSWORD/);
    expect(await User.countDocuments()).toBe(0);
  });
});

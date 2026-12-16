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
  it('creates five accounts, seven listings, two claims, a removal and a suspension', async () => {
    const result = await seedDemo({ password: PASSWORD });
    expect(result.emails).toEqual([
      'demo.finder@example.edu',
      'demo.owner@example.edu',
      'demo.student@example.edu',
      'demo.spammer@example.edu',
      'demo.moderator@example.edu',
    ]);

    const users = await User.find().select('+passwordHash').lean();
    expect(users).toHaveLength(5);
    expect(users.filter((u) => u.role === 'ADMIN').map((u) => u.email)).toEqual([
      'demo.moderator@example.edu',
    ]);
    expect(users.filter((u) => u.status === 'SUSPENDED').map((u) => u.email)).toEqual([
      'demo.spammer@example.edu',
    ]);
    expect(users.every((u) => u.passwordHash.startsWith('$2'))).toBe(true);
    expect(JSON.stringify(users)).not.toContain(PASSWORD);

    expect(await Listing.countDocuments()).toBe(7);
    expect(await Listing.countDocuments({ status: 'CLAIMED' })).toBe(1);
    expect(await Listing.countDocuments({ status: 'REMOVED', creatorSuspended: true })).toBe(1);
    expect((await Claim.find().lean()).map((c) => c.status).sort()).toEqual([
      'APPROVED',
      'PENDING',
    ]);
    expect(await ActivityLog.countDocuments({ action: 'CLAIM_APPROVED' })).toBe(1);
    expect(await ActivityLog.countDocuments({ action: 'LISTING_REMOVED' })).toBe(1);
    expect(await ActivityLog.countDocuments({ action: 'USER_SUSPENDED' })).toBe(1);
  });

  it('uses the campus domain when one is configured', async () => {
    const result = await seedDemo({ password: PASSWORD, emailDomain: 'college.edu' });
    expect(result.emails.every((email) => email.endsWith('@college.edu'))).toBe(true);
  });

  it('refuses to run twice, and changes nothing the second time', async () => {
    await seedDemo({ password: PASSWORD });
    await expect(seedDemo({ password: PASSWORD })).rejects.toThrow(/already exist/);
    expect(await User.countDocuments()).toBe(5);
    expect(await Listing.countDocuments()).toBe(7);
  });

  it('rejects a weak or missing password without creating anything', async () => {
    await expect(seedDemo({ password: 'short' })).rejects.toThrow(/DEMO_PASSWORD/);
    await expect(seedDemo({ password: undefined })).rejects.toThrow(/DEMO_PASSWORD/);
    expect(await User.countDocuments()).toBe(0);
  });
});

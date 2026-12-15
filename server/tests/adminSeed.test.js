import { describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcrypt';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { seedAdmin } from '../src/services/adminSeed.service.js';
import { useTestDatabase } from './support/db.js';
import { testConfig } from './helpers.js';

useTestDatabase();

const admin = { name: 'Retrivo Admin', email: 'Admin@Example.edu', password: 'admin-pass-123' };

describe('seedAdmin (FR-07, NFR-S13)', () => {
  it('creates an ACTIVE ADMIN with a hashed password and a normalized email', async () => {
    expect(await seedAdmin(admin)).toEqual({ action: 'created', email: 'admin@example.edu' });

    const stored = await User.findOne({ email: 'admin@example.edu' }).select('+passwordHash');
    expect(stored.role).toBe('ADMIN');
    expect(stored.status).toBe('ACTIVE');
    expect(await bcrypt.compare(admin.password, stored.passwordHash)).toBe(true);
  });

  it('lets the seeded admin log in through the normal endpoint', async () => {
    await seedAdmin(admin);
    const res = await request(createApp(testConfig()))
      .post('/api/auth/login')
      .send({ email: admin.email, password: admin.password });
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe('ADMIN');
  });

  it('applies the registration password rules', async () => {
    await expect(seedAdmin({ ...admin, password: 'weak' })).rejects.toThrow(/ADMIN_PASSWORD/);
    await expect(seedAdmin({ ...admin, email: 'nope' })).rejects.toThrow(/ADMIN_EMAIL/);
    await expect(seedAdmin({ ...admin, name: undefined })).rejects.toThrow(/ADMIN_NAME/);
    expect(await User.countDocuments()).toBe(0);
  });

  it('never puts the password in an error message', async () => {
    await expect(seedAdmin({ ...admin, password: 'secretpassword' })).rejects.not.toThrow(
      /secretpassword/,
    );
  });

  it('refuses to overwrite an existing account without force', async () => {
    await User.create({ name: 'Student', email: 'admin@example.edu', passwordHash: 'x' });
    await expect(seedAdmin(admin)).rejects.toThrow(/--force/);
    expect((await User.findOne({ email: 'admin@example.edu' })).role).toBe('USER');
  });

  it('with force, resets the account as an ACTIVE ADMIN with the new password', async () => {
    await User.create({
      name: 'Old',
      email: 'admin@example.edu',
      passwordHash: 'x',
      status: 'SUSPENDED',
      suspendedReason: 'test',
    });
    expect(await seedAdmin({ ...admin, force: true })).toEqual({
      action: 'updated',
      email: 'admin@example.edu',
    });

    const stored = await User.findOne({ email: 'admin@example.edu' })
      .select('+passwordHash')
      .lean();
    expect(stored).toMatchObject({ name: admin.name, role: 'ADMIN', status: 'ACTIVE' });
    expect(stored.suspendedReason).toBeUndefined();
    expect(await bcrypt.compare(admin.password, stored.passwordHash)).toBe(true);
    expect(await User.countDocuments()).toBe(1);
  });

  it('ignores ALLOWED_EMAIL_DOMAIN: staff may use another domain', async () => {
    // seedAdmin takes no domain setting at all; registration still enforces it.
    await expect(seedAdmin({ ...admin, email: 'staff@gmail.com' })).resolves.toMatchObject({
      action: 'created',
    });
  });
});

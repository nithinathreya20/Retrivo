import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';

import { ensureIndexes } from '../src/db/connect.js';
import { User } from '../src/models/User.js';
import { Listing } from '../src/models/Listing.js';
import { buildBrowseQuery } from '../src/services/listing.service.js';
import { useTestDatabase } from './support/db.js';

useTestDatabase();

/** Every stage name in an explain() plan, outermost first. */
function stages(explain) {
  const names = [];
  (function walk(stage) {
    if (!stage) return;
    names.push(stage.stage);
    walk(stage.inputStage);
    (stage.inputStages ?? []).forEach(walk);
  })(explain.queryPlanner.winningPlan.queryPlan ?? explain.queryPlanner.winningPlan);
  return names;
}

describe('ensureIndexes (Code0 CL-1)', () => {
  it('resolves when every index can be built', async () => {
    await expect(ensureIndexes()).resolves.toBeUndefined();
  });

  it('fails startup when a unique index cannot be built over existing duplicates', async () => {
    await User.collection.dropIndex('email_1');
    try {
      const duplicate = { name: 'Dup', email: 'dup@example.edu', passwordHash: 'x' };
      await User.collection.insertMany([{ ...duplicate }, { ...duplicate }]);
      await expect(ensureIndexes([User])).rejects.toThrow(/Could not build the indexes for User/);
    } finally {
      await User.collection.deleteMany({});
      await User.createIndexes();
    }
  });
});

describe('listing indexes (Code0 SD-2, SD-3)', () => {
  it('sorts My listings from the index, not in memory', async () => {
    const explain = await Listing.find({ createdBy: new mongoose.Types.ObjectId() })
      .sort({ createdAt: -1, _id: -1 })
      .explain('queryPlanner');
    expect(stages(explain)).not.toContain('SORT');
    expect(JSON.stringify(explain.queryPlanner.winningPlan)).toContain(
      'createdBy_1_createdAt_-1__id_-1',
    );
  });

  it('answers the default Browse filter, including creatorSuspended, from the index', async () => {
    const { filter } = buildBrowseQuery({ status: 'OPEN', sort: 'newest' });
    expect(filter).toHaveProperty('creatorSuspended', false);
    const explain = await Listing.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .explain('queryPlanner');
    const plan = JSON.stringify(explain.queryPlanner.winningPlan);
    expect(plan).toContain('status_1_createdAt_-1__id_-1_creatorSuspended_1');
    expect(stages(explain)).not.toContain('SORT');
  });
});

import { afterAll, afterEach, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

/**
 * Starts a throwaway one-member replica set for the calling test file
 * (transactions need a replica set, NFR-D1), clears every collection after
 * each test, and stops it at the end. Never touches the developer's database.
 */
export function useTestDatabase() {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri('retrivo-test'));
    // Build unique indexes before tests rely on them.
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  }, 120_000);

  afterEach(async () => {
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await replSet?.stop();
  });
}

import { describe, expect, it } from 'vitest';
import { assertReplicaSet } from '../src/db/connect.js';

describe('assertReplicaSet', () => {
  it('accepts a replica set member', () => {
    expect(() => assertReplicaSet({ isWritablePrimary: true, setName: 'rs0' })).not.toThrow();
  });

  it('rejects a standalone mongod with setup instructions', () => {
    expect(() => assertReplicaSet({ isWritablePrimary: true })).toThrow(/replica set/);
    expect(() => assertReplicaSet({ isWritablePrimary: true })).toThrow(/--replSet rs0/);
  });

  it('rejects a missing hello result', () => {
    expect(() => assertReplicaSet(undefined)).toThrow(/replica set/);
  });
});

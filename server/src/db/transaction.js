import mongoose from 'mongoose';

/**
 * Runs `work(session)` in a MongoDB transaction (NFR-D1): every write inside
 * either commits together or not at all. Pass `{ session }` to each operation.
 * The driver retries transient errors by re-running `work`; the conditional
 * updates inside re-check the current status, so a retry can never apply a
 * stale change: it fails with 409 instead.
 */
export function withTransaction(work) {
  return mongoose.connection.transaction((session) => work(session));
}

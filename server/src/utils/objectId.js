import { AppError } from './AppError.js';

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/**
 * URL ids are checked before any query runs (NFR-S3). A malformed id gets the
 * same 404 as a missing document, so the client shows one "not found" page.
 */
export function assertObjectId(id, message = 'Resource not found') {
  if (typeof id !== 'string' || !OBJECT_ID.test(id)) throw AppError.notFound(message);
  return id;
}

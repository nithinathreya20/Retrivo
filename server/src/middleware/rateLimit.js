import { rateLimit } from 'express-rate-limit';
import { AppError } from '../utils/AppError.js';

/**
 * Rate limiter that reports through the central error handler, so a 429 has
 * the standard { error: { code: 'RATE_LIMITED' } } shape. One store per call:
 * each app instance (and each test) gets independent counters.
 */
export function createRateLimiter({
  limit,
  windowMs,
  message,
  skipSuccessfulRequests = false,
  skipFailedRequests = false,
  keyGenerator,
}) {
  return rateLimit({
    windowMs,
    limit,
    // When true, responses with status < 400 are not counted.
    skipSuccessfulRequests,
    // When true, responses with status >= 400 are not counted.
    skipFailedRequests,
    // Default key is the client IP; per-user limiters pass their own.
    ...(keyGenerator && { keyGenerator }),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => next(new AppError(429, 'RATE_LIMITED', message)),
  });
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/**
 * NFR-S7: separate counters per IP for login and register (AU-3).
 * - login: 10 *failed* attempts per 15 minutes. Successful logins are not
 *   counted, so normal use (and a demo behind the shared Vite-proxy IP) never
 *   hits the limit, while password guessing still does.
 * - register: 10 attempts per 15 minutes, successful or not, to slow down
 *   mass account creation.
 */
export const AUTH_RATE_LIMIT = Object.freeze({
  login: Object.freeze({ limit: 10, windowMs: FIFTEEN_MINUTES, skipSuccessfulRequests: true }),
  register: Object.freeze({ limit: 10, windowMs: FIFTEEN_MINUTES }),
});

/**
 * IM-5: at most 20 listings created per user per hour, so one account can't
 * flood Browse. Keyed by user id (the route runs after requireAuth), and only
 * successful creations count: fixing validation errors never uses it up.
 */
export const LISTING_CREATE_RATE_LIMIT = Object.freeze({
  limit: 20,
  windowMs: 60 * 60 * 1000,
  skipFailedRequests: true,
});

/**
 * NFR-S7, R-5: claim submissions, 20 per hour per user and 30 per hour per IP,
 * to slow down guessing a listing's private details with many claims. Only
 * accepted claims count, so a validation error or a 409 doesn't use them up.
 */
export const CLAIM_CREATE_RATE_LIMIT = Object.freeze({
  perUser: Object.freeze({ limit: 20, windowMs: 60 * 60 * 1000, skipFailedRequests: true }),
  perIp: Object.freeze({ limit: 30, windowMs: 60 * 60 * 1000, skipFailedRequests: true }),
});

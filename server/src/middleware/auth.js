import mongoose from 'mongoose';
import { User, USER_STATUS } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { AUTH_COOKIE_NAME, clearAuthCookie, verifyAuthToken } from '../utils/authCookie.js';
import { accountSuspendedError } from '../services/auth.service.js';

/**
 * Authenticates the request from the HTTP-only cookie and attaches req.user.
 * The user is re-read from the database on every request, so role changes and
 * suspension apply immediately rather than when the token expires (FR-09).
 */
export function createRequireAuth(config) {
  return async function requireAuth(req, res, next) {
    const token = req.cookies?.[AUTH_COOKIE_NAME];
    if (!token) return next(AppError.unauthorized());

    let payload;
    try {
      payload = verifyAuthToken(token, config);
    } catch (err) {
      clearAuthCookie(res, config);
      const expired = err.name === 'TokenExpiredError';
      return next(
        AppError.unauthorized(
          expired ? 'Your session has expired. Please log in again.' : 'Invalid session',
        ),
      );
    }

    if (!mongoose.isValidObjectId(payload.sub)) {
      clearAuthCookie(res, config);
      return next(AppError.unauthorized('Invalid session'));
    }

    try {
      const user = await User.findById(payload.sub);
      if (!user) {
        clearAuthCookie(res, config);
        return next(AppError.unauthorized('Invalid session'));
      }
      if (user.status === USER_STATUS.SUSPENDED) {
        clearAuthCookie(res, config);
        return next(accountSuspendedError());
      }
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** Use after requireAuth. Admin-only routes answer 403 to other roles (NFR-S5). */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!roles.includes(req.user.role)) return next(AppError.forbidden());
    next();
  };
}

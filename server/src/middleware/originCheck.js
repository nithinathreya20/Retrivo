import { AppError } from '../utils/AppError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence in depth (NFR-S11, R-15). SameSite=Lax already keeps the cookie
 * off cross-site POSTs; this also rejects any state-changing request whose
 * Origin header is present but is not the app's own origin. Requests with no
 * Origin (curl, server-to-server, tests) are allowed: they carry no ambient
 * browser cookie, so they cannot be forged by another site.
 */
export function createOriginCheck({ CLIENT_ORIGIN }) {
  const allowed = new URL(CLIENT_ORIGIN).origin;
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (origin !== undefined && origin !== allowed) {
      return next(new AppError(403, 'BAD_ORIGIN', 'Request origin is not allowed'));
    }
    next();
  };
}

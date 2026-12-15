import jwt from 'jsonwebtoken';

export const AUTH_COOKIE_NAME = 'retrivo_session';
const JWT_ALGORITHM = 'HS256';

/**
 * Cookie flags (NFR-S2):
 * - httpOnly: page scripts can't read the token, so XSS can't steal it.
 * - sameSite 'lax': not sent on cross-site POST/PATCH/DELETE (CSRF, NFR-S11).
 *   Works because the client and API share one origin (Vite proxy locally).
 * - secure in production: only sent over HTTPS.
 * - maxAge matches the JWT expiry.
 */
function cookieOptions(config) {
  return { httpOnly: true, sameSite: 'lax', secure: config.isProduction, path: '/' };
}

/** The token carries only the user id; role and status are re-read on every request (FR-09). */
export function signAuthToken(userId, config) {
  return jwt.sign({}, config.JWT_SECRET, {
    algorithm: JWT_ALGORITHM,
    subject: String(userId),
    expiresIn: config.JWT_EXPIRES_IN,
  });
}

/** Throws jsonwebtoken's errors (TokenExpiredError, JsonWebTokenError) on a bad token. */
export function verifyAuthToken(token, config) {
  // Pinning the algorithm rejects "alg: none" and algorithm-confusion tokens.
  return jwt.verify(token, config.JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
}

export function setAuthCookie(res, userId, config) {
  res.cookie(AUTH_COOKIE_NAME, signAuthToken(userId, config), {
    ...cookieOptions(config),
    maxAge: config.JWT_EXPIRES_MS,
  });
}

export function clearAuthCookie(res, config) {
  // Same name, path and flags as when it was set, or the browser keeps it.
  res.clearCookie(AUTH_COOKIE_NAME, cookieOptions(config));
}

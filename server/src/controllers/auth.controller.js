import { authenticate, registerUser } from '../services/auth.service.js';
import { toSelfUser } from '../serializers/user.serializer.js';
import { clearAuthCookie, setAuthCookie } from '../utils/authCookie.js';

/** The token only ever travels in the Set-Cookie header, never in a body (NFR-S2). */
export function createAuthController(config) {
  return {
    async register(req, res) {
      const user = await registerUser(req.body);
      setAuthCookie(res, user._id, config);
      res.status(201).json({ data: { user: toSelfUser(user) } });
    },

    async login(req, res) {
      const user = await authenticate(req.body);
      setAuthCookie(res, user._id, config);
      res.json({ data: { user: toSelfUser(user) } });
    },

    // Works with or without a valid session, so a stale cookie can always be cleared.
    logout(req, res) {
      clearAuthCookie(res, config);
      res.status(204).end();
    },

    me(req, res) {
      res.json({ data: { user: toSelfUser(req.user) } });
    },
  };
}

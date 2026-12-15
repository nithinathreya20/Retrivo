import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { validateBody } from '../middleware/validate.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { loginSchema, registerSchema } from '../validators/auth.schemas.js';

export function createAuthRouter(config, { requireAuth, authRateLimit }) {
  const router = Router();
  const controller = createAuthController(config);
  // Two independent limiters, so registering never uses up the login allowance (AU-3).
  const loginLimiter = createRateLimiter({
    ...authRateLimit.login,
    message: 'Too many failed login attempts. Please try again later.',
  });
  const registerLimiter = createRateLimiter({
    ...authRateLimit.register,
    message: 'Too many registration attempts. Please try again later.',
  });
  const register = registerSchema(config.ALLOWED_EMAIL_DOMAIN);

  // Express 5 forwards rejected promises from async handlers to the error handler.
  router.post('/register', registerLimiter, validateBody(register), controller.register);
  router.post('/login', loginLimiter, validateBody(loginSchema), controller.login);
  router.post('/logout', controller.logout);
  router.get('/me', requireAuth, controller.me);

  return router;
}

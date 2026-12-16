import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';

import healthRoutes from './routes/health.routes.js';
import referenceRoutes from './routes/reference.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createListingRouter } from './routes/listing.routes.js';
import { createClaimRouter } from './routes/claim.routes.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createActivityRouter } from './routes/activity.routes.js';
import { createNotificationRouter } from './routes/notification.routes.js';
import { createRequireAuth } from './middleware/auth.js';
import { createOriginCheck } from './middleware/originCheck.js';
import { AUTH_RATE_LIMIT, CLAIM_CREATE_RATE_LIMIT } from './middleware/rateLimit.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';

/**
 * Builds the Express app without starting a server or connecting to the
 * database, so tests can drive it directly with Supertest.
 *
 * Responses: success is { data: ... } (204 has no body); errors are
 * { error: { code, message, details? } } from the central error handler.
 *
 * `options.authRateLimit` ({ login, register }) lets tests raise the limits; the
 * default is NFR-S7's 10 requests per 15 minutes. `options.claimRateLimit`
 * ({ perUser, perIp }) does the same for claim submissions.
 */
export function createApp(
  config,
  { authRateLimit = AUTH_RATE_LIMIT, claimRateLimit = CLAIM_CREATE_RATE_LIMIT } = {},
) {
  const app = express();

  app.disable('x-powered-by');
  // Off by default so X-Forwarded-For can't be spoofed to dodge rate limits.
  // Set TRUST_PROXY to the hop count only behind a known proxy (NFR-S12).
  if (config.TRUST_PROXY) app.set('trust proxy', config.TRUST_PROXY);

  app.use(helmet());
  // Explicit allowlist of one origin; credentials so the browser sends the cookie (NFR-S6).
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  if (config.NODE_ENV !== 'test') {
    // Method, URL, status and timing only: no bodies, cookies or headers (NFR-P4).
    app.use(morgan(config.isProduction ? 'combined' : 'dev'));
  }
  app.use('/api', createOriginCheck(config));

  const requireAuth = createRequireAuth(config);

  app.use('/api/health', healthRoutes);
  app.use('/api/reference', referenceRoutes);
  app.use('/api/auth', createAuthRouter(config, { requireAuth, authRateLimit }));
  app.use('/api/listings', createListingRouter({ requireAuth, claimRateLimit }));
  app.use('/api/claims', createClaimRouter({ requireAuth }));
  app.use('/api/admin', createAdminRouter({ requireAuth }));
  app.use('/api/activity', createActivityRouter({ requireAuth }));
  app.use('/api/notifications', createNotificationRouter({ requireAuth }));

  app.use('/api', notFoundHandler);
  app.use(createErrorHandler(config));

  return app;
}

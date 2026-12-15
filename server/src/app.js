import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';

import healthRoutes from './routes/health.routes.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';

/**
 * Builds the Express app without starting a server or connecting to the
 * database, so tests can drive it directly with Supertest.
 */
export function createApp(config) {
  const app = express();

  app.disable('x-powered-by');
  // Off by default so X-Forwarded-For can't be spoofed to dodge rate limits.
  // Set TRUST_PROXY to the hop count only behind a known proxy (NFR-S12).
  if (config.TRUST_PROXY) app.set('trust proxy', config.TRUST_PROXY);

  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  if (config.NODE_ENV !== 'test') {
    // Method, URL, status and timing only: no bodies, cookies or headers (NFR-P4).
    app.use(morgan(config.isProduction ? 'combined' : 'dev'));
  }

  app.use('/api/health', healthRoutes);

  app.use('/api', notFoundHandler);
  app.use(createErrorHandler(config));

  return app;
}

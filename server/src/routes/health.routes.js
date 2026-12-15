import { Router } from 'express';
import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

const router = Router();

/**
 * 200 only when the API can reach the database; otherwise 503, so a process
 * monitor or load balancer sees the outage (AR-2) instead of a healthy 200.
 */
router.get('/', (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return next(new AppError(503, 'DATABASE_UNAVAILABLE', 'The database is not connected'));
  }
  res.json({ data: { status: 'ok', database: 'connected' } });
});

export default router;

import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

const {
  MongoNetworkError,
  MongoNotConnectedError,
  MongoServerSelectionError,
  MongoTopologyClosedError,
} = mongoose.mongo;

/**
 * The database is down or unreachable (the driver gave up selecting a server,
 * or the connection dropped mid-request). This is not a bug in the request, so
 * it gets a 503 the client can retry, and never the driver's message, which
 * names hosts and ports.
 */
export function isDatabaseUnavailable(err) {
  return (
    err instanceof MongoServerSelectionError ||
    err instanceof MongoNetworkError ||
    err instanceof MongoNotConnectedError ||
    err instanceof MongoTopologyClosedError
  );
}

export function notFoundHandler(req, res, next) {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Central error handler. Known errors keep their status and message; anything
 * unexpected becomes a generic 500 so internals never leak (NFR-S10).
 */
export function createErrorHandler({ isProduction }) {
  // Express identifies error handlers by their four-argument signature.
  return function errorHandler(err, req, res, next) {
    // AR-8: a response that has started can't be replaced by an error body.
    // Express's default handler then closes the connection.
    if (res.headersSent) return next(err);
    if (err instanceof AppError) {
      return res.status(err.status).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined && { details: err.details }),
        },
      });
    }

    // Malformed JSON or an oversized body, as reported by express.json().
    if (err.type === 'entity.parse.failed') {
      return res
        .status(400)
        .json({ error: { code: 'BAD_REQUEST', message: 'Malformed JSON body' } });
    }
    if (err.type === 'entity.too.large') {
      return res
        .status(413)
        .json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' } });
    }

    // Other client errors from Express and its body parser (e.g. 415 for an
    // unsupported charset or content encoding). `expose` marks the message as
    // safe to show; without this they would surface as 500s (IM-1).
    if (
      err.expose === true &&
      Number.isInteger(err.status) &&
      err.status >= 400 &&
      err.status < 500
    ) {
      return res.status(err.status).json({
        error: {
          code: err.status === 415 ? 'UNSUPPORTED_MEDIA_TYPE' : 'BAD_REQUEST',
          message: err.message || 'Bad request',
        },
      });
    }

    if (isDatabaseUnavailable(err)) {
      // One line, not the stack: an outage would otherwise flood the log.
      console.error(`Database unavailable: ${err.name}: ${err.message}`);
      return res.status(503).json({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Retrivo is temporarily unavailable. Please try again in a moment.',
        },
      });
    }

    console.error(err);
    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: isProduction ? 'Something went wrong' : err.message || 'Something went wrong',
      },
    });
  };
}

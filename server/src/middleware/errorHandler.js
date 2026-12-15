import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, res, next) {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Central error handler. Known errors keep their status and message; anything
 * unexpected becomes a generic 500 so internals never leak (NFR-S10).
 */
export function createErrorHandler({ isProduction }) {
  // Express identifies error handlers by their four-argument signature.
  // eslint-disable-next-line no-unused-vars
  return function errorHandler(err, req, res, next) {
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

    console.error(err);
    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: isProduction ? 'Something went wrong' : err.message || 'Something went wrong',
      },
    });
  };
}

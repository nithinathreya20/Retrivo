/**
 * An expected, client-facing error. The error handler turns it into
 * { error: { code, message, details? } } with the given HTTP status (NFR-D4).
 * The client reacts to `code`, not only to the status (FR-65).
 */
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(message = 'Bad request', details) {
    return new AppError(400, 'BAD_REQUEST', message, details);
  }

  /** 400 with per-field messages: details = { fields: { email: '...' } }. */
  static validation(fields, message = 'Please correct the highlighted fields') {
    return new AppError(400, 'VALIDATION_ERROR', message, { fields });
  }

  static unauthorized(message = 'Authentication required') {
    return new AppError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = 'You do not have permission to do this') {
    return new AppError(403, 'FORBIDDEN', message);
  }

  static notFound(message = 'Resource not found') {
    return new AppError(404, 'NOT_FOUND', message);
  }

  static conflict(message = 'Conflict', details) {
    return new AppError(409, 'CONFLICT', message, details);
  }
}

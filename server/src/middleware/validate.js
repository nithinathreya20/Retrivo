import { AppError } from '../utils/AppError.js';

/** Turns Zod issues into { field: firstMessage }, the shape the client shows (FR-62). */
export function zodIssuesToFields(issues) {
  const fields = {};
  for (const issue of issues) {
    const key = issue.path.length ? issue.path.join('.') : '_';
    fields[key] ??= issue.message;
  }
  return fields;
}

/**
 * Validates req.body with a Zod schema and replaces it with the parsed result,
 * so unknown keys (e.g. `role`) are stripped before any handler sees them (NFR-S3).
 * A schema factory receives req, for rules that depend on config.
 */
export function validateBody(schemaOrFactory) {
  return (req, res, next) => {
    const schema = typeof schemaOrFactory === 'function' ? schemaOrFactory(req) : schemaOrFactory;
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) return next(AppError.validation(zodIssuesToFields(result.error.issues)));
    req.body = result.data;
    next();
  };
}

/**
 * Validates req.query. Express 5's req.query is read-only, so the parsed,
 * defaulted result is stored on req.validatedQuery for the handler.
 */
export function validateQuery(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.query ?? {});
    if (!result.success) return next(AppError.validation(zodIssuesToFields(result.error.issues)));
    req.validatedQuery = result.data;
    next();
  };
}

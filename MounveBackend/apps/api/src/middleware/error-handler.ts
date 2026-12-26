import type { ErrorHandler } from 'hono';
import { ZodError } from 'zod';
import { log } from '../lib/logger';

export const errorHandler: ErrorHandler = (err, c) => {
  log.error({ err, path: c.req.path.replace(/(\/store\/orders\/).+/, '$1[link]'), method: c.req.method }, 'Unhandled error');

  if (err instanceof ZodError) {
    return c.json({
      success: false,
      error: 'Validation failed',
      details: err.issues.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    }, 400);
  }

  // Don't leak internal errors in production
  const message = process.env.NODE_ENV === 'production'
    ? 'Internal server error'
    : err.message;

  return c.json({ success: false, error: message }, 500);
};

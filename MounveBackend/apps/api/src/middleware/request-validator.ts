import type { MiddlewareHandler } from 'hono';

const MAX_BODY_SIZE = 1024 * 1024; // 1MB
const MAX_UPLOAD_BODY_SIZE = 8 * 1024 * 1024; // 8MB — image uploads need more room than JSON bodies

// Methods our own frontend ever sends a body with. None of it is streamed
// from a source of unknown length, so a genuine client always knows the size
// upfront and sets Content-Length — only a deliberately crafted request
// (chunked transfer-encoding with no Content-Length) would omit it, which
// previously skipped this size check entirely instead of being caught by it.
const BODY_BEARING_METHODS = new Set(['POST', 'PUT', 'PATCH']);

export function requestValidator(): MiddlewareHandler {
  return async (c, next) => {
    const contentLength = c.req.header('content-length');
    const isImageUpload = /\/images\/upload$/.test(c.req.path);
    const limit = isImageUpload ? MAX_UPLOAD_BODY_SIZE : MAX_BODY_SIZE;

    if (contentLength) {
      if (parseInt(contentLength) > limit) {
        return c.json({ success: false, error: 'Request body too large' }, 413);
      }
    } else if (BODY_BEARING_METHODS.has(c.req.method)) {
      return c.json({ success: false, error: 'Content-Length header is required' }, 411);
    }

    await next();
  };
}

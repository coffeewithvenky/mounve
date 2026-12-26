import { createClient } from 'redis';
import { log } from './logger';

// Without this, a missing REDIS_URL in production silently connects to
// localhost instead — rate limiting falls back to per-instance memory with
// no error, and the misconfiguration only surfaces later as a confusing gap
// in cross-instance rate limits, not a clear failure at boot.
if (process.env.NODE_ENV === 'production' && !process.env.REDIS_URL) {
  throw new Error('REDIS_URL must be set in production');
}

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

export const redis = createClient({ url: REDIS_URL });

redis.on('error', (err: Error) => log.error({ err }, 'Redis client error'));
redis.on('connect', () => log.info('Redis connected'));

// Connect on import
redis.connect().catch((err: Error) => log.error({ err }, 'Failed to connect to Redis'));

/**
 * Check if Redis is currently connected and ready.
 */
export function isRedisReady(): boolean {
  return redis.isReady;
}

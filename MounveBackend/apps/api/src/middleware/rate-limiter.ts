import type { MiddlewareHandler } from 'hono';
import { redis, isRedisReady } from '../lib/redis';
import { log } from '../lib/logger';
import { getClientIp } from '../lib/request-ip';

interface RateLimitConfig {
  windowMs: number;
  max: number;
  /** Gives the limiter its own count, shared by every path it covers. */
  name?: string;
}

// In-memory fallback store (used when Redis is unavailable)
const memoryStore = new Map<string, { count: number; resetAt: number }>();

// Cleanup old in-memory entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of memoryStore) {
    if (now > value.resetAt) memoryStore.delete(key);
  }
}, 300000);

// INCR and PEXPIRE as separate round trips left a window where a crash or
// dropped connection between the two calls leaves the key with no TTL —
// it then never resets and permanently rate-limits that key. A single Lua
// script makes the read-increment-and-conditionally-expire atomic.
const RATE_LIMIT_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`;

/**
 * Check rate limit using an atomic Redis Lua script (sliding window).
 * Returns { count, ttlMs } or null if Redis call fails.
 */
export async function redisRateLimit(
  redisKey: string,
  windowMs: number
): Promise<{ count: number; ttlMs: number } | null> {
  try {
    const [count, ttl] = (await redis.eval(RATE_LIMIT_SCRIPT, {
      keys: [redisKey],
      arguments: [windowMs.toString()],
    })) as [number, number];

    return { count, ttlMs: ttl > 0 ? ttl : windowMs };
  } catch (err) {
    log.error({ err }, 'Redis rate limiter error, falling back to in-memory');
    return null;
  }
}

/**
 * In-memory fallback rate limit check.
 */
function memoryRateLimit(
  key: string,
  windowMs: number
): { count: number; ttlMs: number } {
  const now = Date.now();
  const record = memoryStore.get(key);

  if (!record || now > record.resetAt) {
    memoryStore.set(key, { count: 1, resetAt: now + windowMs });
    return { count: 1, ttlMs: windowMs };
  }

  record.count++;
  return { count: record.count, ttlMs: record.resetAt - now };
}

export function rateLimiter(config: RateLimitConfig): MiddlewareHandler {
  return async (c, next) => {
    const ip = getClientIp(c);
    // A named limiter shares one count across all the paths it covers.
    const key = config.name ? `${config.name}:${ip}` : `${ip}:${c.req.path}`;

    const windowSeconds = Math.ceil(config.windowMs / 1000);
    const redisKey = `ratelimit:${key}:${windowSeconds}`;

    let result: { count: number; ttlMs: number };

    if (isRedisReady()) {
      const redisResult = await redisRateLimit(redisKey, config.windowMs);
      result = redisResult ?? memoryRateLimit(key, config.windowMs);
    } else {
      result = memoryRateLimit(key, config.windowMs);
    }

    const remaining = Math.max(0, config.max - result.count);

    c.header('X-RateLimit-Limit', config.max.toString());
    c.header('X-RateLimit-Remaining', remaining.toString());

    if (result.count > config.max) {
      c.header('Retry-After', Math.ceil(result.ttlMs / 1000).toString());
      return c.json(
        { success: false, error: 'Too many requests. Please try again later.' },
        429
      );
    }

    await next();
  };
}

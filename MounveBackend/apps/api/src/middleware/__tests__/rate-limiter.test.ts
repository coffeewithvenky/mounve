// This file needs a real Redis connection to prove the fix, unlike the rest
// of the suite (see vitest.setup.ts) which mocks Redis away entirely to
// avoid leaving open handles. Vitest isolates each test file's module
// registry by default, so unmocking here doesn't affect other files.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.unmock('../../lib/redis');

const { redis } = await import('../../lib/redis');
const { redisRateLimit } = await import('../rate-limiter');

beforeAll(async () => {
  if (!redis.isOpen) await redis.connect();
});

afterAll(async () => {
  await redis.quit();
});

describe('redisRateLimit', () => {
  it('increments sequentially and sets a TTL on the first request', async () => {
    const key = `test:ratelimit:sequential:${crypto.randomUUID()}`;
    const first = await redisRateLimit(key, 5000);
    const second = await redisRateLimit(key, 5000);

    expect(first?.count).toBe(1);
    expect(second?.count).toBe(2);

    const ttl = await redis.pTTL(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(5000);
  });

  // Regression test: the old implementation did INCR, then a separate
  // PEXPIRE, then a separate PTTL as three round trips. A crash or dropped
  // connection between INCR and PEXPIRE left the key permanently without a
  // TTL, so it never reset. Firing genuine concurrent requests through the
  // real atomic Lua script proves every increment lands exactly once with
  // no lost updates, which the old multi-round-trip version could not
  // guarantee under concurrency either.
  it('never loses or duplicates a count under concurrent requests', async () => {
    const key = `test:ratelimit:concurrent:${crypto.randomUUID()}`;

    const results = await Promise.all(
      Array.from({ length: 50 }, () => redisRateLimit(key, 5000))
    );

    const counts = results.map((r) => r?.count).sort((a, b) => (a ?? 0) - (b ?? 0));
    expect(counts).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  });

  it('performs the check as a single atomic round trip, not separate INCR/PEXPIRE/PTTL calls', async () => {
    const key = `test:ratelimit:roundtrip:${crypto.randomUUID()}`;

    const before = await redis.info('commandstats');
    await redisRateLimit(key, 5000);
    const after = await redis.info('commandstats');

    const evalCalls = (label: string) =>
      Number(label.match(/cmdstat_eval(?:_ro)?:calls=(\d+)/)?.[1] ?? 0);

    expect(evalCalls(after) - evalCalls(before)).toBe(1);
  });
});

import { prisma, Prisma } from '@mounve/db';
import { log } from './logger';

// Short cache: these are read on every cart/checkout page load and every
// order creation, but change rarely (an admin editing a rate in Settings).
// Avoids a DB round trip per request without needing a full invalidation/
// pubsub setup for what is currently a single-instance deployment — a
// write clears the cached entry immediately, so the API instance that
// made the change sees it right away either way.
const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { value: unknown; expiresAt: number }>();

// Reads one setting, falling back to `defaultValue` if no row exists yet
// (a fresh install, or a key nobody has ever changed from its shipped
// default) or if the DB read itself fails. A settings lookup must never be
// able to break checkout — the caller always gets a usable number back.
export async function getSetting<T>(key: string, defaultValue: T): Promise<T> {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value as T;

  try {
    const row = await prisma.storeSetting.findUnique({ where: { key } });
    const value = row ? (row.value as T) : defaultValue;
    cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  } catch (err) {
    log.error({ err, key }, 'Failed to read store setting, using default');
    return defaultValue;
  }
}

export async function setSetting(key: string, value: Prisma.InputJsonValue): Promise<void> {
  await prisma.storeSetting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
  // Invalidate rather than update-in-place so a concurrent read that's
  // already mid-flight against the old cached value can't win a race and
  // re-populate the cache with stale data right after this write.
  cache.delete(key);
}

// Test-only escape hatch: the in-memory cache above is module-level and
// survives across test files in the same vitest worker, which would leak a
// setting written by one test's resetDb-truncated DB into the next test's
// "should still be the default" expectation. resetDb() calls this so every
// test starts with a genuinely cold cache, matching its own "clean slate"
// guarantee for every other table.
export function clearSettingsCacheForTests(): void {
  cache.clear();
}

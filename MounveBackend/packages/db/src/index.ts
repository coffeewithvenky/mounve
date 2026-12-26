import { PrismaClient } from '@prisma/client';

// Prisma Client connects lazily on the first query rather than at
// construction, so a missing DATABASE_URL in production would otherwise boot
// successfully and only fail later on whatever request happens to hit the
// database first — this catches it at startup instead.
if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL must be set in production');
}

// Without connection_limit set on the URL, Prisma's query engine sizes the
// pool from the host's CPU count (num_cpus * 2 + 1) — unpredictable across
// environments (a small VPS and a CI runner report different CPU counts)
// and easy to accidentally exceed Postgres's own max_connections once more
// than one process/instance connects. Force it explicit instead.
function withPoolParams(url: string): string {
  const parsed = new URL(url);
  if (!parsed.searchParams.has('connection_limit')) {
    parsed.searchParams.set('connection_limit', process.env.DATABASE_CONNECTION_LIMIT ?? '10');
  }
  if (!parsed.searchParams.has('pool_timeout')) {
    parsed.searchParams.set('pool_timeout', process.env.DATABASE_POOL_TIMEOUT ?? '10');
  }
  return parsed.toString();
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  ...(process.env.DATABASE_URL
    ? { datasources: { db: { url: withPoolParams(process.env.DATABASE_URL) } } }
    : {}),
});

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export { PrismaClient };
export * from '@prisma/client';

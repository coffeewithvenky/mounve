import { execSync } from 'node:child_process';
import path from 'node:path';
import { PrismaClient } from '@mounve/db';
import { TEST_WORKERS, testDatabaseUrl } from './vitest.databases';

/** Migrates one database, then clones it for each worker. */
export default async function setup(): Promise<void> {
  const base = new URL(testDatabaseUrl());
  const name = base.pathname.slice(1);
  const admin = new URL(base);
  admin.pathname = '/postgres';
  const db = new PrismaClient({ datasources: { db: { url: admin.toString() } } });
  try {
    const existing = await db.$queryRaw<unknown[]>`SELECT 1 FROM pg_database WHERE datname = ${name}`;
    if (!existing.length) await db.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
    execSync('npx prisma migrate deploy', {
      cwd: path.resolve(__dirname, '../../packages/db'),
      env: { ...process.env, DATABASE_URL: base.toString() },
      stdio: 'pipe',
    });
    for (let worker = 1; worker <= TEST_WORKERS; worker++) {
      await db.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}_w${worker}" WITH (FORCE)`);
      await db.$executeRawUnsafe(`CREATE DATABASE "${name}_w${worker}" TEMPLATE "${name}"`);
      // Throwaway data, so there is no need to wait for the disk.
      await db.$executeRawUnsafe(`ALTER DATABASE "${name}_w${worker}" SET synchronous_commit = off`);
    }
  } finally {
    await db.$disconnect();
  }
}

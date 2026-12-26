export const TEST_WORKERS = 4;

const baseUrl = process.env.TEST_DATABASE_URL ?? 'postgresql://mounve:mounve@127.0.0.1:5442/mounve_test';

/** Tests empty every table, so they must never be pointed at a real database. */
export function testDatabaseUrl(worker?: number): string {
  const url = new URL(baseUrl);
  if (!url.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a database ending in _test');
  if (worker) url.pathname += `_w${worker}`;
  return url.toString();
}

import { expect, it, vi } from 'vitest';
import { assertProductionEnv } from '../env';

it('requires core secrets and excludes live integrations in catalog-only mode', () => {
  const env = {
    NODE_ENV: 'production', MOUNVE_CATALOG_ONLY: 'true',
    DATABASE_URL: 'db', REDIS_URL: 'redis', STORE_URL: 'store', ADMIN_URL: 'admin', API_PUBLIC_URL: 'api',
    JWT_SECRET: 'a'.repeat(32), JWT_REFRESH_SECRET: 'b'.repeat(32),
    ORDER_TOKEN_SECRET: 'c'.repeat(32), STOREFRONT_API_KEY: 'd'.repeat(32),
  };
  expect(() => assertProductionEnv(env)).not.toThrow();
  expect(() => assertProductionEnv({ ...env, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
  expect(() => assertProductionEnv({ ...env, RAZORPAY_KEY_ID: 'live' })).toThrow(/Remove payment/);
  expect(() => assertProductionEnv({ ...env, MOUNVE_CATALOG_ONLY: 'false' })).toThrow(/RAZORPAY_KEY_ID/);
});

it('blocks checkout and payment callbacks before processing a request', async () => {
  vi.stubEnv('MOUNVE_CATALOG_ONLY', 'true');
  try {
    const { app } = await import('../../app');
    for (const path of ['/api/store/checkout', '/api/store/checkout/verify', '/api/webhooks/razorpay']) {
      const response = await app.request(path, { method: 'POST', headers: { 'Content-Length': '0' } });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: 'Catalog only' });
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

import { vi } from 'vitest';
import { testDatabaseUrl } from './vitest.databases';

const worker = Number(process.env.VITEST_POOL_ID ?? 1);

// Route/lib modules read these at import time (lib/jwt.ts, lib/razorpay.ts,
// lib/uploads.ts), so they must be set before any test file imports the app —
// setupFiles run before a test file's own imports are evaluated.
process.env.NODE_ENV ??= 'test';
process.env.JWT_SECRET ??= 'test-jwt-secret';
process.env.JWT_REFRESH_SECRET ??= 'test-jwt-refresh-secret';
process.env.RAZORPAY_KEY_ID ??= 'rzp_test_fixture_key';
process.env.RAZORPAY_KEY_SECRET ??= 'test-razorpay-key-secret';
process.env.RAZORPAY_WEBHOOK_SECRET ??= 'test-razorpay-webhook-secret';
process.env.STOREFRONT_API_KEY = 'test-storefront-key';
process.env.ORDER_TOKEN_SECRET = 'test-order-token-secret';
process.env.STORE_URL = 'https://mounve.test/store';
process.env.ADMIN_URL = 'https://admin.mounve.test';
process.env.SHIPROCKET_PICKUP_LOCATION = 'Test';
process.env.ADMIN_EMAIL = 'staff@example.com';
process.env.REDIS_URL ??= 'redis://127.0.0.1:6389';
process.env.LOG_LEVEL ??= 'silent';
// Always the worker's own test database, whatever DATABASE_URL the shell has.
process.env.DATABASE_URL = testDatabaseUrl(worker);
// Isolated from the real dev/prod uploads folder — already covered by
// .gitignore's `apps/api/uploads/` rule since it nests underneath it.
process.env.UPLOAD_DIR = `./uploads/.test-tmp-${worker}`;
// Small enough that a couple of test-fixture images can exercise the quota
// cap without writing gigabytes to disk (see routes/__tests__/upload-images.test.ts).
process.env.MAX_TOTAL_UPLOAD_BYTES ??= String(20 * 1024);

// The rate limiter falls back to an in-memory store whenever Redis isn't
// ready. Tests never need a real Redis, and a real connect() attempt (fired
// at module import time in lib/redis.ts) would leave an open TCP handle that
// keeps the Vitest process alive after the run finishes.
vi.mock('./src/lib/redis', () => ({
  redis: {},
  isRedisReady: () => false,
}));

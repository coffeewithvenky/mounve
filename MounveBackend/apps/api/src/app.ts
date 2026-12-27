import { Hono } from 'hono';
import path from 'node:path';
import fs from 'node:fs/promises';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { UPLOAD_DIR, mimeForFilename } from './lib/uploads';
import { rateLimiter } from './middleware/rate-limiter';
import { requestValidator } from './middleware/request-validator';
import { requireStorefront } from './middleware/storefront';
import { errorHandler } from './middleware/error-handler';
import { adminRoutes } from './routes/admin';
import { adminOrderRoutes } from './routes/admin-orders';
import { authRoutes } from './routes/auth';
import { healthRoutes } from './routes/health';
import { productRoutes } from './routes/products';
import { settingsRoutes } from './routes/settings';
import { storeCartRoutes } from './routes/store-cart';
import { storeCheckoutRoutes } from './routes/store-checkout';
import { storeOrderRoutes } from './routes/store-orders';
import { webhookRoutes } from './routes/webhooks';

const app = new Hono();

app.use('/api/*', secureHeaders());
// Product images are public and shown on other origins, so only this route relaxes the resource policy.
app.use('/uploads/*', secureHeaders({ crossOriginResourcePolicy: 'cross-origin' }));
// Only the admin site calls the API from a browser. Shoppers go through the storefront server.
app.use('*', cors({
  origin: process.env.ADMIN_URL || 'http://localhost:3001',
  credentials: true,
  allowMethods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowHeaders: ['Content-Type', 'Authorization'],
  maxAge: 86400,
}));

const signInLimit = rateLimiter({ windowMs: 900000, max: 20, name: 'sign-in' });
for (const route of ['login', 'forgot-password', 'reset-password', 'change-password']) app.use(`/api/auth/${route}`, signInLimit);
// Webhooks are signed and arrive in bursts from a few Razorpay addresses, so they are not limited.
const generalLimit = rateLimiter({ windowMs: 60000, max: 100 });
app.use('/api/*', (c, next) => (c.req.path.startsWith('/api/webhooks/') ? next() : generalLimit(c, next)));
app.use('*', requestValidator());
app.onError(errorHandler);

app.route('/api/health', healthRoutes);
app.route('/api/auth', authRoutes);
app.route('/api/products', productRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/admin/orders', adminOrderRoutes);
app.route('/api/admin', adminRoutes);
if (process.env.MOUNVE_CATALOG_ONLY === 'true') {
  for (const path of ['/api/webhooks/*', '/api/store/*']) {
    app.all(path, (c) => c.json({ error: 'Catalog only' }, 503));
  }
} else {
  app.route('/api/webhooks', webhookRoutes);
  app.use('/api/store/*', requireStorefront());
  app.route('/api/store/cart', storeCartRoutes);
  app.route('/api/store/checkout', storeCheckoutRoutes);
  app.route('/api/store/orders', storeOrderRoutes);
}

// Filenames are always <uuid>.<ext>, so this pattern also blocks path traversal.
app.get('/uploads/:filename', async (c) => {
  const filename = c.req.param('filename');
  if (!/^[0-9a-f-]+\.(jpg|jpeg|png|webp|gif)$/i.test(filename)) return c.notFound();
  try {
    const data = await fs.readFile(path.join(UPLOAD_DIR, filename));
    return c.body(new Uint8Array(data), 200, {
      'Content-Type': mimeForFilename(filename),
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
  } catch {
    return c.notFound();
  }
});

app.notFound((c) => c.json({ success: false, error: 'Not Found' }, 404));

export { app };

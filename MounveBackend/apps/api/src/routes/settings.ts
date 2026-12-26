import { Hono } from 'hono';
import { TAX_RATE, DEFAULT_SHIPPING_PRICES, FREE_SHIPPING_THRESHOLD } from '@mounve/shared';
import { getSetting } from '../lib/settings';

export const settingsRoutes = new Hono();

// GET /api/settings/public — no auth: the storefront (header banner, product
// pages, homepage, cart/checkout) reads this so what it displays always
// matches what checkout actually charges, instead of a build-time constant
// that silently drifts from whatever an admin has since changed in
// Settings. Deliberately returns only the subset of StoreSetting keys that
// are safe and meaningful for a customer to see — not a passthrough of the
// whole table.
settingsRoutes.get('/public', async (c) => {
  const [taxRate, shippingPrices, freeShippingThreshold] = await Promise.all([
    getSetting('taxRate', TAX_RATE),
    getSetting('shippingPrices', DEFAULT_SHIPPING_PRICES),
    getSetting('freeShippingThreshold', FREE_SHIPPING_THRESHOLD),
  ]);
  return c.json({ success: true, data: { taxRate, shippingPrices, freeShippingThreshold } });
});

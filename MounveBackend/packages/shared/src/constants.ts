export const SIZES = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'] as const;

export const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
  REFUNDED: 'Refunded',
};

// Method names, delivery windows, and display labels — these don't change
// without a real operational shift (a new courier tier), so they stay in
// code. The *prices* are admin-editable (StoreSetting key "shippingPrices",
// see lib/settings.ts) — DEFAULT_SHIPPING_PRICES below is only the
// fallback used until an admin has ever changed one, or if that DB read
// fails.
export const SHIPPING_RATES = {
  STANDARD: { price: 99, days: '5-7', label: 'Standard Shipping' },
  EXPRESS: { price: 199, days: '2-3', label: 'Express Shipping' },
} as const;

export const DEFAULT_SHIPPING_PRICES: Record<keyof typeof SHIPPING_RATES, number> = {
  STANDARD: SHIPPING_RATES.STANDARD.price,
  EXPRESS: SHIPPING_RATES.EXPRESS.price,
};

// GST on apparel: 5% (the rate for garments, not the general 18% goods
// rate — confirmed against the actual product category, not assumed).
// Admin-editable (StoreSetting key "taxRate") — this is the fallback.
export const TAX_RATE = 0.05;

// Admin-editable (StoreSetting key "freeShippingThreshold") — this is the
// fallback default.
export const FREE_SHIPPING_THRESHOLD = 1999;
export const MAX_CART_ITEMS = 20;
export const MAX_QUANTITY_PER_ITEM = 10;

export const RATE_LIMITS = {
  GENERAL: { windowMs: 60000, max: 100 },
  AUTH: { windowMs: 900000, max: 5 },
  CHECKOUT: { windowMs: 60000, max: 10 },
} as const;

export const JWT_CONFIG = {
  ACCESS_TOKEN_EXPIRY: '15m',
  REFRESH_TOKEN_EXPIRY: '7d',
} as const;

export const BRAND = {
  name: 'Mounve',
  tagline: 'Move. Evolve. Become.',
  currency: 'INR',
  currencySymbol: '\u20B9',
} as const;

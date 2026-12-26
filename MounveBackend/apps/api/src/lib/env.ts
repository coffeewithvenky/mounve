const REQUIRED = [
  'DATABASE_URL',
  'REDIS_URL',
  'JWT_SECRET',
  'JWT_REFRESH_SECRET',
  'STOREFRONT_API_KEY',
  'ORDER_TOKEN_SECRET',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
  'RAZORPAY_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'FROM_EMAIL',
  'ADMIN_EMAIL',
  'STORE_URL',
  'ADMIN_URL',
  'API_PUBLIC_URL',
] as const;

const SECRETS = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'STOREFRONT_API_KEY', 'ORDER_TOKEN_SECRET'] as const;

/** Stops a misconfigured production server at startup instead of on a customer's payment. */
export function assertProductionEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV !== 'production') return;
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length) throw new Error(`Missing required settings: ${missing.join(', ')}`);
  const weak = SECRETS.filter((name) => env[name]!.length < 32);
  if (weak.length) throw new Error(`Use at least 32 random characters for: ${weak.join(', ')}`);
  if (new Set(SECRETS.map((name) => env[name])).size < SECRETS.length) throw new Error('Each secret must be different');
}

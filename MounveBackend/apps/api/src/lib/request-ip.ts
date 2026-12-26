import { isIP } from 'node:net';
import type { Context } from 'hono';
import { timingSafeEqualString } from './crypto';

/** True when the request comes from our own storefront server. */
export function isStorefront(c: Context): boolean {
  const expected = process.env.STOREFRONT_API_KEY;
  const given = c.req.header('x-storefront-key');
  return Boolean(expected && given && timingSafeEqualString(expected, given));
}

/**
 * The address used for rate limits and audit logs.
 *
 * Shoppers reach the API through the storefront server, which passes their address in
 * X-Shopper-IP. That header is believed only alongside the storefront key. Otherwise every
 * shopper would share one rate limit, or anyone could choose their own address.
 *
 * All other traffic arrives through Caddy, which appends the real peer to X-Forwarded-For,
 * so only the last entry is trustworthy.
 */
export function getClientIp(c: Context): string {
  if (isStorefront(c)) {
    const shopper = c.req.header('x-shopper-ip')?.trim();
    if (shopper && isIP(shopper)) return shopper;
  }
  const hops = (c.req.header('x-forwarded-for') ?? '').split(',').map((hop) => hop.trim()).filter(Boolean);
  return hops.at(-1) || c.req.header('x-real-ip') || 'unknown';
}

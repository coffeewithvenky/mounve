import crypto from 'node:crypto';
import { timingSafeEqualString } from './crypto';

export const newCartToken = (): string => crypto.randomBytes(32).toString('base64url');

export const hashToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');

const signOrder = (orderId: string): string =>
  crypto.createHmac('sha256', process.env.ORDER_TOKEN_SECRET!).update(`order:${orderId}`).digest('base64url');

/**
 * Lets a guest open their own order. Derived rather than stored, so the payment
 * webhook can put the link in the email after the shopper's browser has closed.
 */
export const orderAccessToken = (orderId: string): string => `${orderId}.${signOrder(orderId)}`;

export function orderIdFromAccessToken(token: string): string | null {
  const [orderId, signature, ...rest] = token.split('.');
  if (!orderId || !signature || rest.length) return null;
  return timingSafeEqualString(signOrder(orderId), signature) ? orderId : null;
}

export const orderUrl = (orderId: string): string =>
  `${(process.env.STORE_URL || 'http://localhost:3000').replace(/\/$/, '')}/order/${orderAccessToken(orderId)}`;

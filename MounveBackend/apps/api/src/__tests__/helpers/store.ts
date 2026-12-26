import crypto from 'node:crypto';
import { app } from '../../app';
import { ADDRESS, CONTACT } from './fixtures';
import { json, jsonHeaders, noBodyHeaders } from './http';

type Options = { token?: string; headers?: Record<string, string> };

/** Calls the API the way the storefront server does. */
export async function store(method: string, path: string, body?: unknown, { token, headers }: Options = {}) {
  const text = body === undefined ? undefined : JSON.stringify(body);
  const extra = { 'X-Storefront-Key': 'test-storefront-key', ...(token ? { 'X-Cart-Token': token } : {}), ...headers };
  const res = await app.request(`/api/store${path}`, {
    method,
    headers: text ? jsonHeaders(text, extra) : noBodyHeaders(extra),
    body: text,
  });
  return { status: res.status, body: await json(res) };
}

export const checkoutBody = (expectedTotal: number, change: Record<string, unknown> = {}) => ({
  contact: CONTACT,
  address: ADDRESS,
  shippingMethod: 'STANDARD',
  expectedTotal,
  ...change,
});

/** Every call comes from a new address, so tests don't meet the checkout rate limit. */
export const checkout = (token: string, expectedTotal: number, change = {}, headers: Record<string, string> = {}) =>
  store('POST', '/checkout', checkoutBody(expectedTotal, change), {
    token,
    headers: { 'X-Shopper-IP': `10.${crypto.randomInt(255)}.${crypto.randomInt(255)}.${crypto.randomInt(255)}`, ...headers },
  });

export async function webhook(event: string, payload: unknown, secret = 'test-razorpay-webhook-secret') {
  const text = JSON.stringify({ event, payload });
  const signature = crypto.createHmac('sha256', secret).update(text).digest('hex');
  return app.request('/api/webhooks/razorpay', {
    method: 'POST',
    headers: jsonHeaders(text, { 'x-razorpay-signature': signature }),
    body: text,
  });
}

export const captured = (payment: unknown) => webhook('payment.captured', { payment: { entity: payment } });

export const verify = (orderId: string, paymentId: string, signature?: string) =>
  store('POST', '/checkout/verify', {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature:
      signature ?? crypto.createHmac('sha256', 'test-razorpay-key-secret').update(`${orderId}|${paymentId}`).digest('hex'),
  });

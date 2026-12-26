import crypto from 'node:crypto';
import { Hono } from 'hono';
import { prisma } from '@mounve/db';
import { checkoutSchema, toPaise, verifyPaymentSchema } from '@mounve/shared';
import { requireCart } from '../middleware/storefront';
import { rateLimiter } from '../middleware/rate-limiter';
import { loadCartLines, subtotalOf } from '../lib/cart';
import { CheckoutError, startCheckout } from '../lib/checkout';
import { timingSafeEqualString } from '../lib/crypto';
import { log } from '../lib/logger';
import { confirmPayment } from '../lib/order-payment';
import { fetchPayment } from '../lib/payments';
import { buildQuote, loadPricingSettings } from '../lib/pricing';
import { orderAccessToken } from '../lib/tokens';

export const storeCheckoutRoutes = new Hono();

storeCheckoutRoutes.post('/quote', requireCart(), async (c) => {
  const lines = await loadCartLines(prisma, c.get('cartId'));
  return c.json({ success: true, data: buildQuote(subtotalOf(lines), await loadPricingSettings()) });
});

storeCheckoutRoutes.post('/', rateLimiter({ windowMs: 60_000, max: 10, name: 'checkout' }), requireCart(), async (c) => {
  const input = checkoutSchema.parse(await c.req.json());
  const key = c.req.header('idempotency-key')?.slice(0, 100) || null;
  try {
    const { status, order } = await startCheckout(c.get('cartId'), input, key);
    const orderToken = orderAccessToken(order.id);
    if (status === 'paid') return c.json({ success: true, data: { status, orderToken } });
    return c.json({
      success: true,
      data: {
        status,
        orderToken,
        razorpayOrderId: order.razorpayOrderId,
        razorpayKeyId: process.env.RAZORPAY_KEY_ID,
        amount: toPaise(order.total),
        currency: 'INR',
      },
    });
  } catch (err) {
    if (!(err instanceof CheckoutError)) throw err;
    return c.json({ success: false, code: err.code, error: err.message, ...err.extra }, err.status);
  }
});

// The browser's return from Razorpay. No bag is needed: the signature proves which payment this is.
storeCheckoutRoutes.post('/verify', async (c) => {
  const body = verifyPaymentSchema.parse(await c.req.json());
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET!)
    .update(`${body.razorpay_order_id}|${body.razorpay_payment_id}`)
    .digest('hex');
  if (!timingSafeEqualString(expected, body.razorpay_signature)) {
    log.warn({ razorpayOrderId: body.razorpay_order_id }, 'Payment signature check failed');
    return c.json({ success: false, code: 'BAD_SIGNATURE', error: 'We could not verify this payment.' }, 400);
  }

  const order = await prisma.order.findUnique({ where: { razorpayOrderId: body.razorpay_order_id } });
  if (!order) return c.json({ success: false, code: 'ORDER_NOT_FOUND', error: 'Order not found.' }, 404);

  // The signature shows the payment was authorised. Only Razorpay can say it was captured in full.
  let status: 'paid' | 'confirming' | 'cancelled' = 'confirming';
  try {
    const payment = await fetchPayment(body.razorpay_payment_id);
    if (payment.status === 'captured') {
      const outcome = await confirmPayment(order.id, payment);
      if (outcome === 'late') status = 'cancelled';
      else if (outcome !== 'mismatch') status = 'paid';
    }
  } catch (err) {
    log.error({ err, orderId: order.id }, 'Could not confirm a payment; waiting for the webhook');
  }
  return c.json({ success: true, data: { status, orderToken: orderAccessToken(order.id) } });
});

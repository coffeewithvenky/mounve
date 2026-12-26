import crypto from 'node:crypto';
import { Hono } from 'hono';
import { prisma } from '@mounve/db';
import { timingSafeEqualString } from '../lib/crypto';
import { log } from '../lib/logger';
import { confirmPayment } from '../lib/order-payment';
import type { GatewayPayment } from '../lib/payments';
import { settleRefund } from '../lib/refunds';

interface RazorpayEvent {
  event: string;
  payload: {
    payment?: { entity: GatewayPayment };
    refund?: { entity: { id: string; notes?: { refundId?: string } | unknown[] } };
  };
}

export const webhookRoutes = new Hono();

// Razorpay redelivers on any error, so every branch must be safe to repeat.
webhookRoutes.post('/razorpay', async (c) => {
  const signature = c.req.header('x-razorpay-signature');
  const rawBody = await c.req.text();
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!).update(rawBody).digest('hex');
  if (!signature || !timingSafeEqualString(expected, signature)) {
    log.error('Razorpay webhook signature check failed');
    return c.json({ error: 'Invalid signature' }, 400);
  }

  const { event, payload } = JSON.parse(rawBody) as RazorpayEvent;
  const payment = payload.payment?.entity;
  const refund = payload.refund?.entity;

  if (event === 'payment.captured' && payment) {
    const order = payment.order_id
      ? await prisma.order.findUnique({ where: { razorpayOrderId: payment.order_id }, select: { id: true } })
      : null;
    if (order) await confirmPayment(order.id, payment);
    else log.warn({ razorpayOrderId: payment.order_id }, 'Payment captured for an unknown order');
  } else if (event === 'payment.failed' && payment) {
    // One failed attempt. The shopper can retry on the same Razorpay order, so it stays open;
    // if they give up, expiry frees the stock.
    log.info({ razorpayOrderId: payment.order_id, paymentId: payment.id }, 'Payment attempt failed');
  } else if (event === 'refund.processed' && refund) {
    await settleRefund(refund, 'PROCESSED');
  } else if (event === 'refund.failed' && refund) {
    await settleRefund(refund, 'FAILED');
  }
  return c.json({ received: true });
});

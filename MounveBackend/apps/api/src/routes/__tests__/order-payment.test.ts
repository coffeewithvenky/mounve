import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@mounve/db';
import { resetDb } from '../../__tests__/helpers/db';
import { calls, gateway, sentEmails, subjects } from '../../__tests__/helpers/gateway';
import { createCartWithItem, createProductWithVariant } from '../../__tests__/helpers/fixtures';
import { captured, checkout, store, verify, webhook } from '../../__tests__/helpers/store';
import { emailsSent } from '../../lib/order-notifications';
import { closeUnpaidOrder } from '../../lib/order-payment';
import { expireUnpaidOrders, sweep } from '../../lib/order-reaper';

vi.mock('../../lib/razorpay', async () => (await import('../../__tests__/helpers/gateway')).razorpayMock());
vi.mock('../../lib/email', async (original) => (await import('../../__tests__/helpers/gateway')).emailMock(original as never));

beforeEach(async () => {
  await resetDb();
  gateway.reset();
  sentEmails.length = 0;
});
afterAll(() => prisma.$disconnect());

const TOTAL = 158900;
const ASHA = 'asha@example.com';
const STAFF = 'staff@example.com';

async function placed() {
  const { product, variant } = await createProductWithVariant({ price: 1490, stock: 10 });
  const { cart, token } = await createCartWithItem({ productId: product.id, variantId: variant.id });
  const { data } = (await checkout(token, TOTAL)).body;
  const { id } = await prisma.order.findFirstOrThrow({ where: { cartId: cart.id } });
  return {
    id, cart, token, variant,
    razorpayOrderId: data.razorpayOrderId as string,
    orderToken: data.orderToken as string,
    order: () => prisma.order.findUniqueOrThrow({ where: { id } }),
    stock: async () => (await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock,
    age: (ms: number) => prisma.order.update({ where: { id }, data: { createdAt: new Date(Date.now() - ms) } }),
  };
}
const HOURS = 60 * 60 * 1000;

describe('confirming a payment', () => {
  it('marks the order paid once, however many times it is reported', async () => {
    const o = await placed();
    const payment = gateway.pay(o.razorpayOrderId, TOTAL);
    await Promise.all([captured(payment), captured(payment), verify(o.razorpayOrderId, payment.id), closeUnpaidOrder(o.id)]);
    await captured(payment);

    expect(await o.order()).toMatchObject({ status: 'PROCESSING', paymentStatus: 'PAID', razorpayPaymentId: payment.id });
    expect(await o.stock()).toBe(9);
    await emailsSent();
    expect(sentEmails).toHaveLength(2);
    expect(subjects(ASHA)).toEqual([expect.stringContaining('Order confirmed')]);
    expect(subjects(STAFF)).toEqual([expect.stringContaining('New order')]);
    expect(sentEmails.find((e) => e.to === ASHA)!.html).toContain(`https://mounve.test/store/order/${o.orderToken}`);
  });

  it('takes only what was bought out of the bag', async () => {
    const o = await placed();
    await store('POST', '/cart/items', { variantId: o.variant.id, quantity: 2 }, { token: o.token });
    await captured(gateway.pay(o.razorpayOrderId, TOTAL));
    expect((await prisma.cartItem.findFirstOrThrow()).quantity).toBe(2);
  });

  it('keeps the order open after a failed attempt, so a retry can succeed', async () => {
    const o = await placed();
    await webhook('payment.failed', { payment: { entity: gateway.pay(o.razorpayOrderId, TOTAL, 'failed') } });
    expect((await o.order()).status).toBe('PENDING');
    await captured(gateway.pay(o.razorpayOrderId, TOTAL));
    expect((await o.order()).paymentStatus).toBe('PAID');
  });

  it.each([
    ['amount', { amount: 100 }],
    ['currency', { currency: 'USD' }],
  ])('refuses the wrong %s and alerts staff once', async (_what, wrong) => {
    const o = await placed();
    const payment = Object.assign(gateway.pay(o.razorpayOrderId, TOTAL), wrong);
    await captured(payment);
    await captured(payment);
    expect(await closeUnpaidOrder(o.id)).toBe('mismatch');
    expect((await o.order()).paymentIssue).toContain(payment.id);
    expect(await o.order()).toMatchObject({ status: 'PENDING', paymentStatus: 'PENDING', refundNeeded: true });
    await emailsSent();
    expect(subjects()).toEqual([expect.stringContaining('Action needed')]);
  });

  it('rejects unsigned webhooks and forged browser returns', async () => {
    const o = await placed();
    const payment = gateway.pay(o.razorpayOrderId, TOTAL);
    expect((await webhook('payment.captured', { payment: { entity: payment } }, 'wrong')).status).toBe(400);
    expect((await verify(o.razorpayOrderId, payment.id, 'forged')).status).toBe(400);
    expect((await o.order()).paymentStatus).toBe('PENDING');
  });

  it('waits when the payment is only authorised or Razorpay does not answer', async () => {
    const o = await placed();
    const payment = gateway.pay(o.razorpayOrderId, TOTAL, 'authorized');
    expect((await verify(o.razorpayOrderId, payment.id)).body.data.status).toBe('confirming');
    calls.fetchPayment.mockRejectedValueOnce(new Error('timeout'));
    expect((await verify(o.razorpayOrderId, payment.id)).body.data.status).toBe('confirming');
    expect((await o.order()).paymentStatus).toBe('PENDING');
  });

  it('records money that arrives after cancellation and asks staff to refund it', async () => {
    const o = await placed();
    expect(await closeUnpaidOrder(o.id)).toBe('cancelled');
    const payment = gateway.pay(o.razorpayOrderId, TOTAL);
    await captured(payment);
    expect(await o.order()).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAID', refundNeeded: true, razorpayPaymentId: payment.id });
    expect((await verify(o.razorpayOrderId, payment.id)).body.data.status).toBe('cancelled');
    expect(await o.stock()).toBe(10);
    await emailsSent();
    expect(subjects(ASHA)).toEqual([]);
    expect(subjects(STAFF)).toEqual([expect.stringContaining('Action needed')]);
  });

  it('alerts staff about a second payment for the same order', async () => {
    const o = await placed();
    await captured(gateway.pay(o.razorpayOrderId, TOTAL));
    const second = gateway.pay(o.razorpayOrderId, TOTAL);
    await captured(second);
    await captured(second);
    await emailsSent();
    expect(sentEmails).toHaveLength(3);
    expect((await o.order()).refundNeeded).toBe(true);
    expect(sentEmails.at(-1)!.html).toContain(second.id);
  });
});

describe('expiry', () => {
  it('cancels an abandoned order after two hours and frees its stock once', async () => {
    const o = await placed();
    await o.age(1.9 * HOURS);
    expect(await expireUnpaidOrders()).toBe(0);
    await o.age(2.1 * HOURS);
    await Promise.all([expireUnpaidOrders(), expireUnpaidOrders()]);
    expect((await o.order()).status).toBe('CANCELLED');
    expect(await o.stock()).toBe(10);
  });

  it('confirms instead of cancelling when the webhook was missed', async () => {
    const o = await placed();
    gateway.pay(o.razorpayOrderId, TOTAL);
    await o.age(3 * HOURS);
    expect(await expireUnpaidOrders()).toBe(0);
    expect((await o.order()).paymentStatus).toBe('PAID');
    expect(await o.stock()).toBe(9);
  });

  it('leaves orders alone when Razorpay cannot be asked or money is on hold', async () => {
    const o = await placed();
    await o.age(3 * HOURS);
    calls.fetchPayments.mockRejectedValueOnce(new Error('down'));
    await expireUnpaidOrders();
    gateway.pay(o.razorpayOrderId, TOTAL, 'authorized');
    await expireUnpaidOrders();
    expect((await o.order()).status).toBe('PENDING');
    expect(await o.stock()).toBe(9);
  });

  it('deletes bags unused for 60 days and keeps their orders', async () => {
    const o = await placed();
    await prisma.$executeRaw`UPDATE "Cart" SET "updatedAt" = now() - interval '61 days'`;
    await sweep();
    expect(await prisma.cart.count()).toBe(0);
    expect((await o.order()).status).toBe('PENDING');
  });
});

describe('GET /api/store/orders/:token', () => {
  it('shows a guest their order without internal or payment IDs', async () => {
    const o = await placed();
    const payment = gateway.pay(o.razorpayOrderId, TOTAL);
    await captured(payment);
    const { status, body } = await store('GET', `/orders/${o.orderToken}`);
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ status: 'PROCESSING', paymentStatus: 'PAID', total: TOTAL, shipping: 9900, gst: 7567, refunded: 0 });
    const text = JSON.stringify(body);
    for (const secret of [o.id, o.cart.id, payment.id, o.razorpayOrderId]) expect(text).not.toContain(secret);
  });

  it('rejects an altered link', async () => {
    const o = await placed();
    for (const token of [o.id, `${o.id}.`, `${o.id}.${'A'.repeat(43)}`, `${o.orderToken}.x`]) {
      expect((await store('GET', `/orders/${token}`)).status).toBe(404);
    }
  });
});

it('keeps stock reserved when a payment hold appears during cancellation', async () => {
  const o = await placed();
  calls.fetchPayments.mockImplementationOnce(async () => {
    await prisma.order.update({ where: { id: o.id }, data: { refundNeeded: true, paymentIssue: 'Review pending' } });
    return { items: [] };
  });
  expect(await closeUnpaidOrder(o.id)).toBe('mismatch');
  expect((await o.order()).status).toBe('PENDING');
  expect(await o.stock()).toBe(9);
});

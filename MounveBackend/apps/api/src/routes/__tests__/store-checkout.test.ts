import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@mounve/db';
import { resetDb } from '../../__tests__/helpers/db';
import { calls, gateway, sentEmails } from '../../__tests__/helpers/gateway';
import { createCartWithItem, createProductWithVariant } from '../../__tests__/helpers/fixtures';
import { captured, checkout, checkoutBody, store } from '../../__tests__/helpers/store';

vi.mock('../../lib/razorpay', async () => (await import('../../__tests__/helpers/gateway')).razorpayMock());
vi.mock('../../lib/email', async (original) => (await import('../../__tests__/helpers/gateway')).emailMock(original as never));

beforeEach(async () => {
  await resetDb();
  gateway.reset();
  sentEmails.length = 0;
});
afterAll(() => prisma.$disconnect());

/** A ₹1,490 item: ₹1,589 with standard delivery. */
const TOTAL = 158900;

async function bag(opts: { price?: number; stock?: number; quantity?: number } = {}) {
  const { product, variant } = await createProductWithVariant({ price: opts.price ?? 1490, stock: opts.stock ?? 10 });
  const { cart, token } = await createCartWithItem({ productId: product.id, variantId: variant.id, quantity: opts.quantity });
  const stock = async () => (await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock;
  return { product, variant, cart, token, stock };
}

describe('POST /api/store/checkout/quote', () => {
  it('includes GST in the total instead of adding it', async () => {
    const { token } = await bag();
    const { body } = await store('POST', '/checkout/quote', {}, { token });
    expect(body.data.options).toEqual([
      expect.objectContaining({ method: 'STANDARD', shipping: 9900, total: 158900, gst: 7567 }),
      expect.objectContaining({ method: 'EXPRESS', shipping: 19900, total: 168900, gst: 8043 }),
    ]);
  });

  it('gives free delivery from the threshold', async () => {
    const { token } = await bag({ price: 1999 });
    const { body } = await store('POST', '/checkout/quote', {}, { token });
    expect(body.data.options.map((o: { total: number }) => o.total)).toEqual([199900, 199900]);
  });
});

describe('POST /api/store/checkout', () => {
  it('creates the order, reserves stock and returns what Razorpay needs', async () => {
    const { token, stock, cart } = await bag({ quantity: 1 });
    const { status, body } = await checkout(token, TOTAL);
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ status: 'pay', amount: TOTAL, currency: 'INR', razorpayOrderId: gateway.orders[0]!.id });
    expect(gateway.orders[0]!.amount).toBe(TOTAL);
    expect(await stock()).toBe(9);

    const order = await prisma.order.findFirstOrThrow({ include: { items: true, shippingAddress: true } });
    expect(order).toMatchObject({
      cartId: cart.id, contactEmail: 'asha@example.com', subtotal: 1490, shippingCost: 99, tax: 75.67, total: 1589,
      status: 'PENDING', paymentStatus: 'PENDING',
    });
    expect(order.shippingAddress).toMatchObject({ name: 'Asha Rao', postalCode: '560001', country: 'IN' });
    // The bag is kept until payment succeeds.
    expect(await prisma.cartItem.count()).toBe(1);
  });

  it('still shows the last unit as available to the shopper whose order holds it', async () => {
    const { token, stock } = await bag({ stock: 1 });
    await checkout(token, TOTAL);
    expect(await stock()).toBe(0);
    expect((await store('GET', '/cart', undefined, { token })).body.data.lines[0].available).toBe(true);
  });

  it('does not start a second order if payment lands while the bag is being read', async () => {
    const { token } = await bag();
    const first = await checkout(token, TOTAL);
    const payment = gateway.pay(first.body.data.razorpayOrderId, TOTAL);
    await Promise.all([captured(payment), checkout(token, TOTAL), checkout(token, TOTAL)]);
    expect(await prisma.order.count()).toBe(1);
  });

  it('stops when the price changed after the shopper saw it', async () => {
    const { token, product, stock } = await bag();
    await prisma.product.update({ where: { id: product.id }, data: { price: 1590 } });
    const { status, body } = await checkout(token, TOTAL);
    expect(status).toBe(409);
    expect(body.code).toBe('TOTAL_CHANGED');
    expect(body.quote.options[0].total).toBe(168900);
    expect(await prisma.order.count()).toBe(0);
    expect(await stock()).toBe(10);
  });

  it('sells the last unit once', async () => {
    const { product, variant, token, stock } = await bag({ stock: 1 });
    const other = await createCartWithItem({ productId: product.id, variantId: variant.id });
    const results = await Promise.all([checkout(token, TOTAL), checkout(other.token, TOTAL)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe('OUT_OF_STOCK');
    expect(await stock()).toBe(0);
  });

  it('reserves nothing if any line is short', async () => {
    const { cart, token, stock } = await bag();
    const scarce = await createProductWithVariant({ price: 100, stock: 1 });
    await prisma.cartItem.create({ data: { cartId: cart.id, productId: scarce.product.id, variantId: scarce.variant.id, quantity: 2 } });
    const { body } = await checkout(token, 178900);
    expect(body.code).toBe('OUT_OF_STOCK');
    expect(await stock()).toBe(10);
    expect(await prisma.order.count()).toBe(0);
  });

  it('creates one order when Pay is clicked several times at once', async () => {
    const { token, stock } = await bag();
    const results = await Promise.all([1, 2, 3].map(() => checkout(token, TOTAL)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(new Set(results.map((r) => r.body.data.razorpayOrderId)).size).toBe(1);
    expect(calls.createOrder).toHaveBeenCalledTimes(1);
    expect(await prisma.order.count()).toBe(1);
    expect(await stock()).toBe(9);
  });

  it('replaces the unpaid order when the bag or address changes', async () => {
    const { token, stock } = await bag();
    await checkout(token, TOTAL);
    const second = await checkout(token, 168900, { shippingMethod: 'EXPRESS' });
    expect(second.status).toBe(200);
    expect((await prisma.order.findMany({ orderBy: { createdAt: 'asc' } })).map((o) => o.status)).toEqual(['CANCELLED', 'PENDING']);
    expect(await stock()).toBe(9);
  });

  it('does not start a second order while a payment is being processed', async () => {
    const { token } = await bag();
    const first = await checkout(token, TOTAL);
    gateway.pay(first.body.data.razorpayOrderId, TOTAL, 'authorized');
    expect((await checkout(token, 168900, { shippingMethod: 'EXPRESS' })).body.code).toBe('PAYMENT_IN_PROGRESS');
  });

  it('notices an order that was already paid instead of charging again', async () => {
    const { token } = await bag();
    const first = await checkout(token, TOTAL);
    gateway.pay(first.body.data.razorpayOrderId, TOTAL);
    const second = await checkout(token, 168900, { shippingMethod: 'EXPRESS' });
    expect(second.body.data).toEqual({ status: 'paid', orderToken: first.body.data.orderToken });
    expect(gateway.orders).toHaveLength(1);
  });

  it('answers a repeated request after payment, when the bag is already empty', async () => {
    const { token } = await bag();
    const key = { 'Idempotency-Key': 'key-1' };
    const first = await checkout(token, TOTAL, {}, key);
    gateway.pay(first.body.data.razorpayOrderId, TOTAL);
    await checkout(token, 168900, { shippingMethod: 'EXPRESS' });
    expect(await prisma.cartItem.count()).toBe(0);
    expect((await checkout(token, TOTAL, {}, key)).body.data.status).toBe('paid');
  });

  it("does not reveal another bag's order through its idempotency key", async () => {
    const mine = await bag();
    const key = { 'Idempotency-Key': 'key-2' };
    await checkout(mine.token, TOTAL, {}, key);
    const theirs = await bag();
    expect((await checkout(theirs.token, TOTAL, {}, key)).body.code).toBe('BAD_KEY');
  });

  it('can be retried after Razorpay was unreachable, without reserving twice', async () => {
    const { token, stock } = await bag();
    calls.createOrder.mockRejectedValueOnce(new Error('timeout'));
    const failed = await checkout(token, TOTAL);
    expect(failed.status).toBe(503);
    expect(failed.body.code).toBe('PAYMENT_UNAVAILABLE');
    expect((await checkout(token, TOTAL)).status).toBe(200);
    expect(await prisma.order.count()).toBe(1);
    expect(await stock()).toBe(9);
  });

  it('refuses an empty bag, a withdrawn product and a bad address', async () => {
    const { token } = await store('POST', '/cart').then((r) => r.body);
    expect((await checkout(token, TOTAL)).body.code).toBe('EMPTY');
    const withdrawn = await bag();
    await prisma.product.update({ where: { id: withdrawn.product.id }, data: { isActive: false } });
    expect((await checkout(withdrawn.token, TOTAL)).body.code).toBe('UNAVAILABLE');
    expect((await checkout(withdrawn.token, TOTAL, { contact: { name: 'A' } })).status).toBe(400);
  });

  it('limits one shopper to ten attempts a minute', async () => {
    const { token } = await bag();
    const attempt = () => store('POST', '/checkout', checkoutBody(1), { token, headers: { 'X-Shopper-IP': '203.0.113.50' } });
    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(409);
    expect((await attempt()).status).toBe(429);
  });
});

describe('retrying an unchanged checkout', () => {
  it('recognizes a capture even before the webhook, without reserving again', async () => {
    const { token, stock } = await bag({ stock: 1 });
    const first = await checkout(token, TOTAL);
    gateway.pay(first.body.data.razorpayOrderId, TOTAL);
    const retry = await checkout(token, TOTAL);
    expect(retry.body.data).toEqual({ status: 'paid', orderToken: first.body.data.orderToken });
    expect(await stock()).toBe(0);
    expect(await prisma.cartItem.count()).toBe(0);
    expect(await prisma.order.count()).toBe(1);
  });

  it.each([
    ['authorized', TOTAL, 'PAYMENT_IN_PROGRESS'],
    ['captured', TOTAL - 1, 'PAYMENT_PROBLEM'],
  ] as const)('holds stock when a payment is %s and unresolved', async (status, amount, code) => {
    const { token, stock } = await bag();
    const first = await checkout(token, TOTAL);
    gateway.pay(first.body.data.razorpayOrderId, amount, status);
    const retry = await checkout(token, TOTAL);
    expect(retry.body.code).toBe(code);
    expect(retry.status).toBe(409);
    expect(await stock()).toBe(9);
    expect(gateway.orders).toHaveLength(1);
  });

  it('keeps the reservation if payment lookup fails, then resumes the same order', async () => {
    const { token, stock } = await bag();
    const first = await checkout(token, TOTAL);
    calls.fetchPayments.mockRejectedValueOnce(new Error('offline'));
    expect((await checkout(token, TOTAL)).status).toBe(503);
    expect((await checkout(token, TOTAL)).body.data).toEqual(first.body.data);
    expect(await stock()).toBe(9);
    expect(gateway.orders).toHaveLength(1);
  });
});

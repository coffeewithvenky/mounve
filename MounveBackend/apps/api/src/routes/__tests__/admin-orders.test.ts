import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@mounve/db';
import { resetDb } from '../../__tests__/helpers/db';
import { calls, gateway, sentEmails, subjects } from '../../__tests__/helpers/gateway';
import type { Prisma } from '@mounve/db';
import { app } from '../../app';
import { createAddress, createOrder, createProductWithVariant, createUser } from '../../__tests__/helpers/fixtures';
import { json, jsonHeaders } from '../../__tests__/helpers/http';
import { webhook } from '../../__tests__/helpers/store';
import { reconcileRefunds } from '../../lib/refunds';

const createShipment = vi.hoisted(() => vi.fn());
vi.mock('../../lib/shiprocket', () => ({ createShipment }));

vi.mock('../../lib/razorpay', async () => (await import('../../__tests__/helpers/gateway')).razorpayMock());
vi.mock('../../lib/email', async (original) => (await import('../../__tests__/helpers/gateway')).emailMock(original as never));

beforeEach(async () => {
  await resetDb();
  gateway.reset();
  sentEmails.length = 0;
});
afterAll(() => prisma.$disconnect());

const ASHA = 'asha@example.com';
let accessToken: string;
beforeEach(async () => {
  createShipment.mockReset().mockResolvedValue(null);
  ({ accessToken } = await createUser({ role: 'ADMIN' }));
});

async function call(method: string, path: string, body: unknown = {}, token = accessToken) {
  const text = JSON.stringify(body);
  const res = await app.request(`/api/admin/orders${path}`, {
    method,
    headers: jsonHeaders(text, { Authorization: `Bearer ${token}` }),
    body: method === 'GET' ? undefined : text,
  });
  return { status: res.status, body: await json(res) };
}

/** Two units sold for ₹998; eight left in stock. */
async function order(change: Prisma.OrderUpdateInput = {}) {
  const address = await createAddress();
  const { product, variant } = await createProductWithVariant({ stock: 8 });
  const created = await createOrder({
    addressId: address.id, variantId: variant.id, productId: product.id, productName: product.name,
    quantity: 2, status: 'PROCESSING', paymentStatus: 'PAID', razorpayPaymentId: `pay_${address.id}`, razorpayOrderId: `order_${address.id}`,
  });
  if (Object.keys(change).length) await prisma.order.update({ where: { id: created.id }, data: change });
  return {
    id: created.id,
    itemId: created.items[0]!.id,
    razorpayOrderId: created.razorpayOrderId!,
    now: () => prisma.order.findUniqueOrThrow({ where: { id: created.id }, include: { refunds: true } }),
    stock: async () => (await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock,
  };
}
const unpaid = { status: 'PENDING', paymentStatus: 'PENDING', razorpayPaymentId: null } as const;

describe('access', () => {
  it('is for admins only', async () => {
    const { accessToken: shopper } = await createUser();
    expect((await call('GET', '', undefined, shopper)).status).toBe(403);
    expect((await app.request('/api/admin/orders')).status).toBe(401);
  });

  it('searches every order, not just one page, and accepts several statuses', async () => {
    const a = await order({ contactName: 'Meera Iyer', contactPhone: '9123456789' });
    const b = await order({ status: 'SHIPPED' });
    const ids = async (query: string) => (await call('GET', `?${query}`)).body.data.map((o: { id: string }) => o.id);
    expect(await ids('q=meera')).toEqual([a.id]);
    expect(await ids('q=91234')).toEqual([a.id]);
    expect(await ids('status=SHIPPED,DELIVERED')).toEqual([b.id]);
    expect(await ids('q=meera&status=SHIPPED')).toEqual([]);
  });

  it('lists orders and filters those needing a refund', async () => {
    const owed = await order({ refundNeeded: true });
    await order();
    expect((await call('GET', '')).body.total).toBe(2);
    expect((await call('GET', '?refundNeeded=true')).body.data.map((o: { id: string }) => o.id)).toEqual([owed.id]);
    expect((await call('GET', '?status=NOPE')).status).toBe(400);
    expect((await call('GET', `/${owed.id}`)).body.data).toMatchObject({ contactEmail: ASHA, shippingAddress: { city: 'Bengaluru' } });
  });
});

describe('status changes', () => {
  it('cannot ship an unpaid order or mark one paid, cancelled or refunded by hand', async () => {
    const pending = await order(unpaid);
    for (const status of ['SHIPPED', 'PROCESSING', 'CONFIRMED']) {
      expect((await call('PATCH', `/${pending.id}/status`, { status })).status).toBe(400);
    }
    const paid = await order();
    for (const status of ['CANCELLED', 'REFUNDED', 'PENDING', 'DELIVERED', undefined]) {
      expect((await call('PATCH', `/${paid.id}/status`, { status })).status).toBe(400);
    }
  });

  it('books one courier when two staff ship at the same moment', async () => {
    createShipment.mockResolvedValue({ shipmentId: 1, trackingNumber: 'AWB1', courierName: null, pickupScheduled: true });
    const o = await order();
    const results = await Promise.all([1, 2].map(() => call('PATCH', `/${o.id}/status`, { status: 'SHIPPED' })));
    expect(createShipment).toHaveBeenCalledTimes(1);
    expect(results.some((r) => r.status === 200)).toBe(true);
    expect((await o.now()).trackingNumber).toBe('AWB1');
  });

  it('emails the customer on shipping, and again when tracking is added later', async () => {
    const o = await order();
    await call('PATCH', `/${o.id}/status`, { status: 'SHIPPED' });
    await vi.waitFor(() => expect(sentEmails).toHaveLength(1));
    await call('PATCH', `/${o.id}/status`, { status: 'SHIPPED', trackingNumber: 'TRACK9' });
    await vi.waitFor(() => expect(sentEmails).toHaveLength(2));
    expect(sentEmails[1]!.html).toContain('TRACK9');
    await call('PATCH', `/${o.id}/status`, { status: 'DELIVERED' });
    expect((await o.now()).status).toBe('DELIVERED');
    expect(sentEmails).toHaveLength(2);
  });
});

describe('cancelling', () => {
  it('cancels an unpaid order and frees its stock', async () => {
    const o = await order(unpaid);
    expect((await call('POST', `/${o.id}/cancel`)).status).toBe(200);
    expect((await o.now()).status).toBe('CANCELLED');
    expect(await o.stock()).toBe(10);
    expect(calls.refund).not.toHaveBeenCalled();
  });

  it('will not cancel an order that turns out to be paid', async () => {
    const o = await order(unpaid);
    gateway.pay(o.razorpayOrderId, 99800);
    expect((await call('POST', `/${o.id}/cancel`)).status).toBe(409);
    expect((await o.now()).paymentStatus).toBe('PAID');
  });

  it('asks for both decisions before cancelling a paid order', async () => {
    const o = await order();
    expect((await call('POST', `/${o.id}/cancel`, { confirmRefund: true })).status).toBe(400);
    expect((await call('POST', `/${o.id}/cancel`, { restock: true })).status).toBe(400);
    expect((await o.now()).status).toBe('PROCESSING');
  });

  it.each([[true, 10], [false, 8]])('refunds in full; restock=%s leaves %i in stock', async (restock, stock) => {
    gateway.refundStatus = 'processed';
    const o = await order();
    expect((await call('POST', `/${o.id}/cancel`, { confirmRefund: true, restock })).status).toBe(200);
    expect(await o.now()).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED', refundNeeded: false });
    expect(await o.stock()).toBe(stock);
    await vi.waitFor(() => expect(subjects(ASHA)).toHaveLength(2));
  });

  it('keeps the debt visible when Razorpay rejects the refund', async () => {
    calls.refund.mockRejectedValueOnce({ statusCode: 400, error: { description: 'Not enough balance' } });
    const o = await order();
    const { status, body } = await call('POST', `/${o.id}/cancel`, { confirmRefund: true, restock: true });
    expect(status).toBe(200);
    expect(body.refundError).toMatch(/Not enough balance/);
    expect(await o.now()).toMatchObject({ status: 'CANCELLED', refundNeeded: true });
    expect((await call('POST', `/${o.id}/refund`)).status).toBe(201);
    expect((await o.now()).refundNeeded).toBe(false);
  });

  it('refunds and restocks once when cancelled twice at the same moment', async () => {
    const o = await order();
    await Promise.all([1, 2].map(() => call('POST', `/${o.id}/cancel`, { confirmRefund: true, restock: true })));
    expect(calls.refund).toHaveBeenCalledTimes(1);
    expect(await o.stock()).toBe(10);
  });

  it('will not cancel a shipped order', async () => {
    const o = await order({ status: 'SHIPPED' });
    expect((await call('POST', `/${o.id}/cancel`, { confirmRefund: true, restock: true })).status).toBe(400);
  });
});

describe('refunds', () => {
  it('never refunds more than was paid, even at the same moment', async () => {
    const o = await order();
    const results = await Promise.all([1, 2, 3].map(() => call('POST', `/${o.id}/refund`, { amount: 500 })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 400, 400]);
    expect((await call('POST', `/${o.id}/refund`)).body.data.amount).toBe(498);
    expect((await call('POST', `/${o.id}/refund`, { amount: 1 })).status).toBe(400);
  });

  it('puts chosen items back on sale once', async () => {
    const o = await order();
    await call('POST', `/${o.id}/refund`, { amount: 100, restockItemIds: [o.itemId] });
    await call('POST', `/${o.id}/refund`, { amount: 100, restockItemIds: [o.itemId] });
    expect(await o.stock()).toBe(10);
  });

  it('marks the order refunded only when Razorpay confirms', async () => {
    const o = await order();
    await call('POST', `/${o.id}/refund`);
    expect((await o.now()).paymentStatus).toBe('PAID');
    const event = { refund: { entity: gateway.refunds[0] } };
    await webhook('refund.processed', event);
    await webhook('refund.processed', event);
    expect(await o.now()).toMatchObject({ status: 'REFUNDED', paymentStatus: 'REFUNDED' });
    await vi.waitFor(() => expect(subjects(ASHA)).toHaveLength(1));
  });

  it('flags a refund that fails later', async () => {
    const o = await order();
    await call('POST', `/${o.id}/refund`);
    await webhook('refund.failed', { refund: { entity: gateway.refunds[0] } });
    expect(await o.now()).toMatchObject({ refundNeeded: true, refunds: [{ status: 'FAILED' }] });
    expect((await call('POST', `/${o.id}/refund`)).status).toBe(201);
  });

  it('will not ship an order whose full refund is on its way', async () => {
    const o = await order();
    await call('POST', `/${o.id}/refund`);
    expect((await call('PATCH', `/${o.id}/status`, { status: 'SHIPPED' })).status).toBe(409);
    const partly = await order();
    await call('POST', `/${partly.id}/refund`, { amount: 10 });
    expect((await call('PATCH', `/${partly.id}/status`, { status: 'SHIPPED' })).status).toBe(200);
  });

  it('needs a stock decision after dispatch', async () => {
    const o = await order({ status: 'DELIVERED' });
    expect((await call('POST', `/${o.id}/refund`)).status).toBe(400);
    expect((await call('POST', `/${o.id}/refund`, { restockItemIds: [] })).status).toBe(201);
    expect(await o.stock()).toBe(8);
  });

  it('notices a failure whose webhook was lost', async () => {
    const o = await order();
    await call('POST', `/${o.id}/refund`);
    gateway.refunds[0]!.status = 'failed';
    await prisma.refund.updateMany({ data: { createdAt: new Date(Date.now() - 11 * 60 * 1000) } });
    await reconcileRefunds();
    expect(await o.now()).toMatchObject({ refundNeeded: true, refunds: [{ status: 'FAILED' }] });
  });

  it('keeps the flag when the failure arrives before the request returns', async () => {
    const o = await order({ refundNeeded: true });
    calls.refund.mockImplementationOnce(async (_id: string, { notes }: { notes: { refundId: string } }) => {
      const refund = { id: 'rfnd_fast', status: 'pending', notes };
      await webhook('refund.failed', { refund: { entity: refund } });
      return refund;
    });
    await call('POST', `/${o.id}/refund`);
    expect(await o.now()).toMatchObject({ refundNeeded: true, refunds: [{ status: 'FAILED' }] });
  });

  it('lets staff close a payment they refunded in Razorpay', async () => {
    const o = await order({ refundNeeded: true, paymentIssue: 'Second payment' });
    expect((await call('POST', `/${o.id}/resolve-payment`)).status).toBe(400);
    expect((await call('POST', `/${o.id}/resolve-payment`, { note: 'Refunded as rfnd_9' })).status).toBe(200);
    expect(await o.now()).toMatchObject({ refundNeeded: false, paymentIssue: null });
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: 'ORDER_PAYMENT_RESOLVED' } });
    expect(JSON.stringify(entry.details)).toContain('rfnd_9');
    expect((await call('POST', `/${o.id}/resolve-payment`, { note: 'again' })).status).toBe(409);
  });

  it('can resend the confirmation, and only for a paid order', async () => {
    const o = await order();
    expect((await call('POST', `/${o.id}/resend-confirmation`)).status).toBe(200);
    await vi.waitFor(() => expect(subjects()).toEqual([expect.stringContaining('Order confirmed')]));
    expect((await call('POST', `/${(await order(unpaid)).id}/resend-confirmation`)).status).toBe(400);
  });

  describe('when Razorpay does not answer', () => {
    const LATER = 11 * 60 * 1000;
    async function unanswered(arrived: boolean) {
      const o = await order();
      calls.refund.mockImplementationOnce(async (_id: string, { notes }: { notes: { refundId: string } }) => {
        if (arrived) gateway.refunds.push({ id: 'rfnd_lost', status: 'processed', notes });
        throw new Error('timeout');
      });
      expect((await call('POST', `/${o.id}/refund`, { restockItemIds: [o.itemId] })).status).toBe(502);
      return o;
    }

    it('blocks a second refund until the first is resolved', async () => {
      const o = await unanswered(true);
      expect((await call('POST', `/${o.id}/refund`)).status).toBe(400);
      expect(calls.refund).toHaveBeenCalledTimes(1);
    });

    it.each([
      [true, { paymentStatus: 'REFUNDED', refundNeeded: false }],
      [false, { paymentStatus: 'PAID', refundNeeded: true }],
    ])('finds out later whether it arrived (%s)', async (arrived, expected) => {
      const o = await unanswered(arrived);
      await reconcileRefunds();
      expect((await o.now()).refunds[0]!.status).toBe('PENDING');
      await prisma.refund.updateMany({ data: { createdAt: new Date(Date.now() - LATER) } });
      await reconcileRefunds();
      expect(await o.now()).toMatchObject(expected);
      // The restock choice made at the time is carried out only if the refund went through.
      expect(await o.stock()).toBe(arrived ? 10 : 8);
      expect(await prisma.auditLog.count({ where: { action: 'ORDER_REFUND_NOT_CONFIRMED' } })).toBe(1);
      await vi.waitFor(() => expect(subjects()).toHaveLength(1));
      expect(subjects(ASHA)).toHaveLength(arrived ? 1 : 0);
    });
  });
});

describe('shipping and refund safeguards', () => {
  it('requires settled payment even if the order is already processing', async () => {
    const o = await order({ paymentStatus: 'FAILED' });
    expect((await call('PATCH', `/${o.id}/status`, { status: 'SHIPPED' })).status).toBe(409);
    expect(createShipment).not.toHaveBeenCalled();
    expect((await o.now()).status).toBe('PROCESSING');
  });

  it('preserves staff tracking entered while the courier responds', async () => {
    const o = await order();
    createShipment.mockImplementationOnce(async () => {
      await prisma.order.update({ where: { id: o.id }, data: { trackingNumber: 'MANUAL' } });
      return { shipmentId: 42, trackingNumber: 'AUTO', pickupScheduled: true };
    });
    await call('PATCH', `/${o.id}/status`, { status: 'SHIPPED' });
    expect(await o.now()).toMatchObject({ trackingNumber: 'MANUAL', shiprocketShipmentId: '42' });
  });

  it('does not restock or notify the buyer for an immediately failed refund', async () => {
    const o = await order();
    gateway.refundStatus = 'failed';
    const result = await call('POST', `/${o.id}/refund`, { restockItemIds: [o.itemId] });
    expect(result.status).toBe(502);
    expect(await o.now()).toMatchObject({ refundNeeded: true, refunds: [{ status: 'FAILED' }] });
    expect(await o.stock()).toBe(8);
    await vi.waitFor(() => expect(subjects()).toHaveLength(1));
    expect(subjects(ASHA)).toHaveLength(0);
  });

  it('rejects restock choices from a different order before sending money', async () => {
    const a = await order();
    const b = await order();
    expect((await call('POST', `/${a.id}/refund`, { restockItemIds: [b.itemId] })).status).toBe(400);
    expect(calls.refund).not.toHaveBeenCalled();
  });

  it('keeps a timed-out refund reserved while the provider history is incomplete', async () => {
    const o = await order();
    calls.refund.mockRejectedValueOnce({ statusCode: 408 });
    expect((await call('POST', `/${o.id}/refund`)).status).toBe(502);
    await prisma.refund.updateMany({ data: { createdAt: new Date(Date.now() - 660000) } });
    const items = Array.from({ length: 100 }, (_, i) => ({ id: 'other' + i }));
    calls.fetchRefunds.mockResolvedValueOnce({ items }).mockResolvedValueOnce({ items });
    await reconcileRefunds();
    expect((await o.now()).refunds[0]?.status).toBe('PENDING');
    expect((await call('POST', `/${o.id}/refund`)).status).toBe(400);
    expect(calls.refund).toHaveBeenCalledTimes(1);
  });

  it('checks subsequent pages before releasing an unanswered refund', async () => {
    const o = await order();
    calls.refund.mockRejectedValueOnce(new Error('timeout'));
    await call('POST', `/${o.id}/refund`, { restockItemIds: [o.itemId] });
    const refundId = (await o.now()).refunds[0]!.id;
    await prisma.refund.updateMany({ data: { createdAt: new Date(Date.now() - 660000) } });
    calls.fetchRefunds.mockResolvedValueOnce({ items: Array.from({ length: 100 }, (_, i) => ({ id: 'other' + i })) })
      .mockResolvedValueOnce({ items: [{ id: 'rfnd_found', status: 'processed', notes: { refundId } }] });
    await reconcileRefunds();
    expect(await o.now()).toMatchObject({ paymentStatus: 'REFUNDED', refunds: [{ status: 'PROCESSED' }] });
    expect(await o.stock()).toBe(10);
  });
});

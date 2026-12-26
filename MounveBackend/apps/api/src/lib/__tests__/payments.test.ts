import { expect, it, vi } from 'vitest';
import { findOrderPayment, paymentMatches } from '../payments';

const fetchPayments = vi.hoisted(() => vi.fn());
vi.mock('../razorpay', () => ({ razorpay: { orders: { fetchPayments } } }));

const order = { razorpayOrderId: 'order_1', total: 1490.25 };
const payment = { id: 'pay_1', order_id: 'order_1', amount: 149025, currency: 'INR', status: 'captured' };

it('matches only identified payments for the full order total in paise', () => {
  expect(paymentMatches(order, payment)).toBe(true);
  for (const change of [{ amount: 149024 }, { currency: 'USD' }, { id: '' }, { order_id: 'order_2' }]) {
    expect(paymentMatches(order, { ...payment, ...change })).toBe(false);
  }
});

it('prefers captured payments to earlier failed and authorized attempts', async () => {
  fetchPayments.mockResolvedValueOnce({ items: [{ ...payment, status: 'failed' }, { ...payment, status: 'authorized' }, payment] });
  expect(await findOrderPayment('order_1')).toEqual(payment);
});

it('keeps authorized payments on hold and allows expiry after failed attempts', async () => {
  fetchPayments.mockResolvedValueOnce({ items: [{ ...payment, status: 'authorized' }] });
  expect((await findOrderPayment('order_1'))?.status).toBe('authorized');
  fetchPayments.mockResolvedValueOnce({ items: [{ ...payment, status: 'failed' }] });
  expect(await findOrderPayment('order_1')).toBeNull();
});

it.each([{ status: 'unknown' }, { status: 'failed', order_id: 'order_2' }])(
  'blocks expiry when the gateway response is ambiguous %j', async (change) => {
    fetchPayments.mockResolvedValueOnce({ items: [{ ...payment, ...change }] });
    await expect(findOrderPayment('order_1')).rejects.toThrow();
  },
);

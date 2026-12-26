import crypto from 'node:crypto';
import { vi } from 'vitest';
import type { GatewayPayment } from '../../lib/payments';

type FakeRefund = { id: string; status: string; notes: { refundId: string } };

/** An in-memory Razorpay. Tests decide what was paid and which calls fail. */
export const gateway = {
  orders: [] as { id: string; amount: number }[],
  payments: [] as GatewayPayment[],
  refunds: [] as FakeRefund[],
  refundStatus: 'pending',
  reset() {
    this.orders = [];
    this.payments = [];
    this.refunds = [];
    this.refundStatus = 'pending';
    for (const mock of Object.values(calls)) mock.mockReset();
    calls.createOrder.mockImplementation(async ({ amount }: { amount: number }) => {
      const order = { id: `order_${crypto.randomUUID()}`, amount };
      this.orders.push(order);
      return order;
    });
    calls.fetchPayments.mockImplementation(async (orderId: string) => ({
      items: this.payments.filter((p) => p.order_id === orderId),
    }));
    calls.fetchPayment.mockImplementation(async (id: string) => this.payments.find((p) => p.id === id));
    calls.refund.mockImplementation(async (_id: string, { notes }: { notes: { refundId: string } }) => {
      const refund = { id: `rfnd_${crypto.randomUUID()}`, status: this.refundStatus, notes };
      this.refunds.push(refund);
      return refund;
    });
    calls.fetchRefunds.mockImplementation(async () => ({ items: this.refunds }));
  },
  pay(razorpayOrderId: string, amount: number, status = 'captured'): GatewayPayment {
    const payment = { id: `pay_${crypto.randomUUID()}`, order_id: razorpayOrderId, status, amount, currency: 'INR' };
    this.payments.push(payment);
    return payment;
  },
};

export const calls = {
  createOrder: vi.fn(),
  fetchPayments: vi.fn(),
  fetchPayment: vi.fn(),
  refund: vi.fn(),
  fetchRefunds: vi.fn(),
};

/** Use as: vi.mock('../../lib/razorpay', async () => (await import('.../gateway')).razorpayMock()) */
export const razorpayMock = () => ({
  razorpay: {
    orders: { create: calls.createOrder, fetchPayments: calls.fetchPayments },
    payments: { fetch: calls.fetchPayment, refund: calls.refund, fetchMultipleRefund: calls.fetchRefunds },
  },
});

export const sentEmails: { to: string; subject: string; html: string }[] = [];

export async function emailMock(original: () => Promise<typeof import('../../lib/email')>) {
  return {
    ...(await original()),
    sendEmail: async (email: (typeof sentEmails)[number]) => {
      sentEmails.push(email);
      return true;
    },
  };
}

export const subjects = (to?: string) => sentEmails.filter((e) => !to || e.to === to).map((e) => e.subject);

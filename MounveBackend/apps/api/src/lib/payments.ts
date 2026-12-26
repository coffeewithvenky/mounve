import type { Order } from '@mounve/db';
import { toPaise } from '@mounve/shared';
import { razorpay } from './razorpay';

/** The parts of a Razorpay payment we rely on. `amount` is in paise. */
export interface GatewayPayment {
  id: string;
  order_id: string;
  status: string;
  amount: number;
  currency: string;
}

type PayableOrder = Pick<Order, 'razorpayOrderId' | 'total'>;

/** Full amount, in rupees, against this order's own Razorpay order. */
export const paymentMatches = (order: PayableOrder, payment: GatewayPayment): boolean =>
  payment.order_id === order.razorpayOrderId &&
  payment.currency === 'INR' &&
  Number(payment.amount) === toPaise(order.total);

export async function fetchPayment(paymentId: string): Promise<GatewayPayment> {
  return (await razorpay.payments.fetch(paymentId)) as unknown as GatewayPayment;
}

/** Asks Razorpay what happened to an order. Throws if Razorpay cannot be reached. */
export async function findOrderPayment(razorpayOrderId: string): Promise<GatewayPayment | null> {
  const { items } = (await razorpay.orders.fetchPayments(razorpayOrderId)) as unknown as { items: GatewayPayment[] };
  return items.find((p) => p.status === 'captured') ?? items.find((p) => p.status === 'authorized') ?? null;
}

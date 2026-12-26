import { prisma, type Prisma, type Order } from '@mounve/db';
import { log } from './logger';
import { findOrderPayment, paymentMatches, type GatewayPayment } from './payments';
import { alertStaff, notifyOrderPaid } from './order-notifications';

const UNPAID: Prisma.OrderWhereInput = { paymentStatus: { in: ['PENDING', 'FAILED'] } };

/** Puts units back on sale, at most once per order item. */
export async function restockItems(tx: Prisma.TransactionClient, orderId: string, itemIds?: string[]): Promise<void> {
  const items = await tx.orderItem.findMany({
    where: { orderId, restockedAt: null, ...(itemIds ? { id: { in: itemIds } } : {}) },
    // Same order as checkout's reservations, so the two cannot deadlock.
    orderBy: { variantId: 'asc' },
  });
  for (const item of items) {
    const claimed = await tx.orderItem.updateMany({
      where: { id: item.id, restockedAt: null },
      data: { restockedAt: new Date() },
    });
    if (claimed.count) {
      await tx.productVariant.update({ where: { id: item.variantId }, data: { stock: { increment: item.quantity } } });
    }
  }
}

/** Takes only what was bought out of the bag, so anything added since stays. */
async function removePurchasedFromCart(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  if (!order.cartId) return;
  for (const item of order.items) {
    const where = { cartId: order.cartId, variantId: item.variantId };
    const reduced = await tx.cartItem.updateMany({
      where: { ...where, quantity: { gt: item.quantity } },
      data: { quantity: { decrement: item.quantity } },
    });
    if (!reduced.count) await tx.cartItem.deleteMany({ where });
  }
}

/** Holds a payment staff must refund in Razorpay, and alerts them the first time it is seen. */
async function flagPayment(orderId: string, payment: GatewayPayment, problem: string): Promise<void> {
  const paymentIssue = `${problem}: ${payment.id}, ${payment.currency} ${Number(payment.amount) / 100}`;
  log.error({ orderId, paymentId: payment.id, amount: payment.amount, currency: payment.currency }, problem);
  const flagged = await prisma.order.updateMany({
    where: { id: orderId, OR: [{ paymentIssue: null }, { paymentIssue: { not: paymentIssue } }] },
    data: { paymentIssue, refundNeeded: true },
  });
  if (flagged.count) {
    alertStaff(orderId, `${paymentIssue}. Refund this payment in the Razorpay dashboard, then mark it resolved in the admin.`);
  }
}

/**
 * marked: this call confirmed the order. already_paid: an earlier call did.
 * late: the order had been cancelled, so the money must go back.
 * mismatch: not this order's payment, or the wrong amount.
 */
export type ConfirmOutcome = 'marked' | 'already_paid' | 'late' | 'mismatch';

/**
 * Records a payment that Razorpay itself reports as captured. Called from the webhook, the
 * browser's return and the expiry job, in any order and possibly at the same time: each change
 * is one conditional update, so exactly one caller wins and sends the emails.
 */
export async function confirmPayment(orderId: string, payment: GatewayPayment): Promise<ConfirmOutcome> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });

  if (payment.status !== 'captured' || !paymentMatches(order, payment)) {
    await flagPayment(orderId, payment, 'Payment does not match the order total');
    return 'mismatch';
  }

  const marked = await prisma.$transaction(async (tx) => {
    // Waits for a checkout of this bag to finish, so it can't start a second order from the old lines.
    if (order.cartId) await tx.$queryRaw`SELECT id FROM "Cart" WHERE id = ${order.cartId} FOR UPDATE`;
    const result = await tx.order.updateMany({
      where: { id: orderId, status: 'PENDING', ...UNPAID },
      data: { status: 'PROCESSING', paymentStatus: 'PAID', razorpayPaymentId: payment.id },
    });
    if (result.count) await removePurchasedFromCart(tx, orderId);
    return result.count > 0;
  });
  if (marked) {
    log.info({ orderId, paymentId: payment.id }, 'Order paid');
    notifyOrderPaid(orderId);
    return 'marked';
  }

  const late = await prisma.order.updateMany({
    where: { id: orderId, status: 'CANCELLED', ...UNPAID },
    data: { paymentStatus: 'PAID', razorpayPaymentId: payment.id, refundNeeded: true },
  });
  if (late.count) {
    log.error({ orderId, paymentId: payment.id }, 'Payment arrived for a cancelled order');
    alertStaff(orderId, 'A payment arrived after this order was cancelled. Refund it from the admin.');
    return 'late';
  }

  const current = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (current.razorpayPaymentId !== payment.id) {
    await flagPayment(orderId, payment, 'Second payment for this order');
  }
  return current.status === 'CANCELLED' || current.status === 'REFUNDED' ? 'late' : 'already_paid';
}

/** mismatch: a payment of the wrong amount is waiting for staff to refund it. */
export type CloseOutcome = 'cancelled' | 'paid' | 'in_flight' | 'mismatch' | 'unreachable' | 'not_open';

// Both retries and cancellations must check the gateway, even before a webhook arrives.
export async function checkPendingPayment(order: Order): Promise<Exclude<CloseOutcome, 'cancelled'> | 'unpaid'> {
  const orderId = order.id;
  if (order.refundNeeded || order.paymentIssue) return 'mismatch';
  if (order.razorpayOrderId) {
    let payment: GatewayPayment | null;
    try {
      payment = await findOrderPayment(order.razorpayOrderId);
    } catch (err) {
      log.error({ err, orderId }, 'Could not check an order with Razorpay');
      return 'unreachable';
    }
    if (payment?.status === 'captured') {
      const outcome = await confirmPayment(orderId, payment);
      if (outcome === 'mismatch') return 'mismatch';
      return outcome === 'late' ? 'not_open' : 'paid';
    }
    // Money is on hold with the bank and may still be captured.
    if (payment) return 'in_flight';
  }

  return 'unpaid';
}

/** Cancels an unpaid order and frees its stock, but only after Razorpay confirms nobody paid. */
export async function closeUnpaidOrder(orderId: string): Promise<CloseOutcome> {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (order.status !== 'PENDING') return order.paymentStatus === 'PAID' && order.status !== 'CANCELLED' ? 'paid' : 'not_open';

  const outcome = await checkPendingPayment(order);
  if (outcome !== 'unpaid') return outcome;

  const cancelled = await prisma.$transaction(async (tx) => {
    const result = await tx.order.updateMany({
      // Don't release stock if a payment order or a hold appeared during the lookup.
      where: {
        id: orderId, status: 'PENDING', ...UNPAID,
        razorpayOrderId: order.razorpayOrderId, refundNeeded: false, paymentIssue: null,
      },
      data: { status: 'CANCELLED' },
    });
    if (result.count) await restockItems(tx, orderId);
    return result.count > 0;
  });
  if (cancelled) return 'cancelled';

  // A webhook got there while we were asking.
  const current = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  if (current.status === 'PENDING') return current.refundNeeded || current.paymentIssue ? 'mismatch' : 'in_flight';
  return current.paymentStatus === 'PAID' && current.status !== 'CANCELLED' ? 'paid' : 'not_open';
}

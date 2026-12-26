import { prisma, type Prisma, type Refund } from '@mounve/db';
import { toPaise, toRupees } from '@mounve/shared';
import { log } from './logger';
import { alertStaff, notifyRefund } from './order-notifications';
import { restockItems } from './order-payment';
import { razorpay } from './razorpay';

export class RefundError extends Error {
  constructor(public readonly status: 400 | 404 | 502, message: string) {
    super(message);
  }
}

/** Marks an order REFUNDED once confirmed refunds cover its total. */
export async function maybeMarkOrderRefunded(orderId: string): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { refunds: { where: { status: 'PROCESSED' } } },
  });
  if (!order || order.paymentStatus === 'REFUNDED') return;
  const refunded = order.refunds.reduce((sum, r) => sum + toPaise(r.amount), 0);
  if (refunded >= toPaise(order.total)) {
    await prisma.order.update({ where: { id: orderId }, data: { paymentStatus: 'REFUNDED', status: 'REFUNDED' } });
    await clearRefundNeeded(orderId);
  }
}

/** Leaves the flag up while a separate payment still has to be refunded in Razorpay. */
const clearRefundNeeded = (orderId: string, where: Prisma.OrderWhereInput = {}) =>
  prisma.order.updateMany({ where: { id: orderId, paymentIssue: null, ...where }, data: { refundNeeded: false } });

/** Razorpay accepted the refund. Whoever stores its ID first restocks and tells the customer, so both happen once. */
async function markSent(row: Refund, razorpayRefundId: string): Promise<void> {
  const attached = await prisma.$transaction(async (tx) => {
    const { count } = await tx.refund.updateMany({ where: { id: row.id, razorpayRefundId: null, status: 'PENDING' }, data: { razorpayRefundId } });
    if (count && row.restockItemIds.length) await restockItems(tx, row.orderId, row.restockItemIds);
    return count > 0;
  });
  if (attached) notifyRefund(row.orderId, row.amount);
}

/** Records Razorpay's final answer on a refund. Safe to call twice. */
export async function settleRefund(
  refund: { id: string; notes?: { refundId?: string } | unknown[] | null },
  status: 'PROCESSED' | 'FAILED',
): Promise<void> {
  const ourId = refund.notes && !Array.isArray(refund.notes) ? refund.notes.refundId : undefined;
  // Razorpay can answer before we have stored its ID, so also match the ID we sent it.
  const row = await prisma.refund.findFirst({
    where: { status: 'PENDING', OR: [{ razorpayRefundId: refund.id }, ...(ourId ? [{ id: ourId, razorpayRefundId: null }] : [])] },
  });
  if (!row) return;
  if (status === 'PROCESSED') await markSent(row, refund.id);
  const settled = await prisma.refund.updateMany({
    where: { id: row.id, status: 'PENDING', OR: [{ razorpayRefundId: null }, { razorpayRefundId: refund.id }] },
    data: { status, razorpayRefundId: refund.id },
  });
  if (!settled.count) return;
  if (status === 'PROCESSED') return maybeMarkOrderRefunded(row.orderId);
  await refundFailed(row);
}

async function refundFailed(row: Refund): Promise<void> {
  await prisma.order.update({ where: { id: row.orderId }, data: { refundNeeded: true } });
  log.error({ orderId: row.orderId, refundId: row.id }, 'Refund failed');
  alertStaff(row.orderId, `A refund of ₹${row.amount} failed. The customer has not been paid back.`);
}

interface RefundRequest {
  orderId: string;
  issuedById: string;
  /** Rupees. Omit to refund everything that is left. */
  amount?: number;
  reason?: string;
  /** Put back on sale once Razorpay accepts the refund. */
  restockItemIds?: string[];
}

export async function issueRefund({ orderId, issuedById, amount, reason, restockItemIds }: RefundRequest): Promise<Refund> {
  // Reserve the amount first, under a lock, so two staff cannot refund the same money.
  const { reserved, paymentId, clearsOrder } = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { refunds: true } });
    if (!order) throw new RefundError(404, 'Order not found');
    if (!order.razorpayPaymentId || !['PAID', 'REFUNDED'].includes(order.paymentStatus)) {
      throw new RefundError(400, 'This order has no payment to refund');
    }
    // Validate against the locked order so a concurrent shipment cannot bypass the choice.
    if ((order.status === 'SHIPPED' || order.status === 'DELIVERED') && !restockItemIds) {
      throw new RefundError(400, 'Choose which items go back into stock, or none.');
    }
    if (restockItemIds?.length) {
      const count = await tx.orderItem.count({ where: { orderId, id: { in: restockItemIds } } });
      if (count !== restockItemIds.length) throw new RefundError(400, 'Choose each item once from this order.');
    }
    const used = order.refunds.filter((r) => r.status !== 'FAILED').reduce((sum, r) => sum + toPaise(r.amount), 0);
    const remaining = toPaise(order.total) - used;
    if (remaining <= 0) throw new RefundError(400, 'This order has already been fully refunded');
    const requested = amount === undefined ? remaining : toPaise(amount);
    if (requested < 1 || requested > remaining) {
      throw new RefundError(400, `Refund amount cannot exceed the remaining ₹${toRupees(remaining)}`);
    }
    return {
      reserved: await tx.refund.create({
        data: { orderId, amount: toRupees(requested), reason: reason || null, status: 'PENDING', issuedById, restockItemIds: restockItemIds ?? [] },
      }),
      paymentId: order.razorpayPaymentId,
      clearsOrder: requested === remaining,
    };
  });

  let sent: { id: string; status?: string };
  try {
    sent = await razorpay.payments.refund(paymentId, {
      amount: toPaise(reserved.amount),
      notes: { refundId: reserved.id },
    });
  } catch (err) {
    log.error({ err, orderId, refundId: reserved.id }, 'Refund request failed');
    const { statusCode: code = 0, error } = (err ?? {}) as { statusCode?: number; error?: { description?: string } };
    if (code >= 400 && code < 500 && code !== 408) {
      // A clear "no": release the amount so staff can try again.
      await prisma.refund.updateMany({ where: { id: reserved.id, status: 'PENDING', razorpayRefundId: null }, data: { status: 'FAILED' } });
      throw new RefundError(502, `Razorpay rejected the refund${error?.description ? `: ${error.description}` : '.'}`);
    }
    // No answer: the refund may have gone through. Failing it here could refund the customer twice.
    throw new RefundError(502, "Razorpay didn't answer, so the refund may or may not have been sent. We'll check automatically. Don't refund it again.");
  }

  if (!sent?.id || !['pending', 'processed', 'failed'].includes(sent.status ?? '')) {
    throw new RefundError(502, 'Refund not confirmed. We will check again automatically. Do not retry.');
  }
  if (sent.status === 'failed') {
    await settleRefund({ id: sent.id, notes: { refundId: reserved.id } }, 'FAILED');
    throw new RefundError(502, 'Razorpay reported that the refund failed.');
  }
  await markSent(reserved, sent.id);
  // Not if Razorpay has already reported this refund as failed.
  if (clearsOrder) await clearRefundNeeded(orderId, { refunds: { none: { id: reserved.id, status: 'FAILED' } } });
  if (sent.status === 'processed') await settleRefund({ id: sent.id }, 'PROCESSED');
  const current = await prisma.refund.findUniqueOrThrow({ where: { id: reserved.id } });
  if (current.status === 'FAILED') throw new RefundError(502, 'Razorpay reported that the refund failed.');
  return current;
}

const UNKNOWN_AFTER_MS = 10 * 60 * 1000;

type GatewayRefund = { id: string; status: string; notes?: { refundId?: string } | unknown[] };

async function findRefund(paymentId: string, row: Refund): Promise<GatewayRefund | null> {
  const count = 100;
  const seen = new Set<string>();
  for (let skip = 0; ; skip += count) {
    const { items } = await razorpay.payments.fetchMultipleRefund(paymentId, { count, skip }) as unknown as { items: GatewayRefund[] };
    for (const item of items) {
      if (!item.id || seen.has(item.id)) throw new Error('Incomplete refund history');
      seen.add(item.id);
      const matches = row.razorpayRefundId
        ? item.id === row.razorpayRefundId
        : !Array.isArray(item.notes) && item.notes?.refundId === row.id;
      if (matches) return item;
    }
    if (items.length < count) return null;
  }
}

/** Checks refunds that are still open: unanswered requests, and results whose webhook never came. */
export async function reconcileRefunds(): Promise<void> {
  const open = await prisma.refund.findMany({
    where: { status: 'PENDING', createdAt: { lt: new Date(Date.now() - UNKNOWN_AFTER_MS) } },
    include: { order: { select: { razorpayPaymentId: true } } },
  });
  for (const row of open) {
    try {
      if (!row.order.razorpayPaymentId) continue;
      const match = await findRefund(row.order.razorpayPaymentId, row);
      if (!match) {
        // Razorpay gave this one an ID, so it exists; ask again next time.
        if (row.razorpayRefundId) continue;
        const failed = await prisma.refund.updateMany({ where: { id: row.id, status: 'PENDING', razorpayRefundId: null }, data: { status: 'FAILED' } });
        if (failed.count) await refundFailed(row);
      } else if (match.status === 'processed' || match.status === 'failed') {
        await settleRefund(match, match.status === 'processed' ? 'PROCESSED' : 'FAILED');
      } else if (match.status === 'pending') {
        await markSent(row, match.id);
      }
    } catch (err) {
      log.error({ err, refundId: row.id }, 'Could not check a refund with Razorpay');
    }
  }
}

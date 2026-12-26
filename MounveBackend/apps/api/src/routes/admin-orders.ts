import { Hono, type Context } from 'hono';
import { prisma, type OrderStatus, type Prisma } from '@mounve/db';
import { cancelOrderSchema, refundSchema, resolvePaymentIssueSchema, toPaise } from '@mounve/shared';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { createAuditLog } from '../lib/audit';
import { notifyCancelled, notifyShipped, resendConfirmation } from '../lib/order-notifications';
import { closeUnpaidOrder, restockItems } from '../lib/order-payment';
import { parsePagination } from '../lib/pagination';
import { RefundError, issueRefund } from '../lib/refunds';
import { getClientIp } from '../lib/request-ip';
import { createShipment } from '../lib/shiprocket';

export const adminOrderRoutes = new Hono();

adminOrderRoutes.use('*', requireAuth(), requireAdmin());

const ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED'];

/**
 * Moves staff can make by hand. Payment confirms an order, and cancelling and refunding have
 * their own actions because they also move money and stock.
 */
const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PROCESSING: ['CONFIRMED', 'SHIPPED'],
  CONFIRMED: ['PROCESSING', 'SHIPPED'],
  SHIPPED: ['PROCESSING', 'DELIVERED'],
  DELIVERED: ['SHIPPED'],
};

const audit = (c: Context, action: string, orderId: string, details: Record<string, unknown>) =>
  createAuditLog({
    userId: c.get('user').id,
    action,
    entity: 'order',
    entityId: orderId,
    details,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

adminOrderRoutes.get('/', async (c) => {
  const { page, limit } = parsePagination(c.req.query(), 20);
  const statuses = c.req.query('status')?.split(',') ?? [];
  if (statuses.some((status) => !ORDER_STATUSES.includes(status))) return c.json({ success: false, error: 'Unknown status' }, 400);

  const q = c.req.query('q')?.trim().slice(0, 100);

  const where: Prisma.OrderWhereInput = {
    ...(statuses.length ? { status: { in: statuses as OrderStatus[] } } : {}),
    ...(c.req.query('refundNeeded') === 'true' ? { refundNeeded: true } : {}),
    ...(q
      ? {
          OR: ['orderNumber', 'contactName', 'contactEmail', 'contactPhone', 'trackingNumber'].map((field) => ({
            [field]: { contains: q, mode: 'insensitive' },
          })),
        }
      : {}),
  };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: { items: true },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.order.count({ where }),
  ]);
  return c.json({ success: true, data: orders, total, page, totalPages: Math.ceil(total / limit) });
});

adminOrderRoutes.get('/:id', async (c) => {
  const order = await prisma.order.findUnique({
    where: { id: c.req.param('id') },
    include: { items: true, shippingAddress: true, refunds: { orderBy: { createdAt: 'desc' } } },
  });
  if (!order) return c.json({ success: false, error: 'Order not found' }, 404);
  return c.json({ success: true, data: order });
});

adminOrderRoutes.patch('/:id/status', async (c) => {
  const id = c.req.param('id');
  const { status, trackingNumber } = (await c.req.json()) as { status?: OrderStatus; trackingNumber?: unknown };

  const existing = await prisma.order.findUnique({
    where: { id },
    include: { shippingAddress: true, items: { include: { variant: { select: { sku: true } } } } },
  });
  if (!existing) return c.json({ success: false, error: 'Order not found' }, 404);

  const changing = status !== existing.status;
  if (!status || !NEXT[existing.status] || (changing && !NEXT[existing.status]!.includes(status))) {
    return c.json({ success: false, error: `An order that is ${existing.status} cannot be set to ${status ?? 'nothing'}.` }, 400);
  }

  // An empty string clears the number; leaving the field out keeps it.
  const tracking = typeof trackingNumber === 'string' ? trackingNumber.trim().slice(0, 100) || null : undefined;

  // Claim the move before booking a courier, so two staff cannot book two shipments.
  // The same lock refunds take, so an order can't be shipped and fully refunded at once.
  const claim = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
    if (changing && status === 'SHIPPED') {
      const order = await tx.order.findUniqueOrThrow({
        where: { id },
        include: { refunds: { where: { status: { not: 'FAILED' } } } },
      });
      const refunded = order.refunds.reduce((sum, refund) => sum + toPaise(refund.amount), 0);
      if (order.paymentStatus !== 'PAID') return 'unpaid';
      if (order.refundNeeded || refunded >= toPaise(order.total)) return 'refund';
    }
    const { count } = await tx.order.updateMany({
      where: { id, status: existing.status },
      data: { status, ...(tracking !== undefined ? { trackingNumber: tracking } : {}) },
    });
    return count ? 'claimed' : 'changed';
  });
  if (claim === 'unpaid') {
    return c.json({ success: false, error: 'Payment must be confirmed before shipping.' }, 409);
  }
  if (claim === 'refund') {
    return c.json({ success: false, error: 'This order has been refunded, or has a payment to refund. It cannot be shipped.' }, 409);
  }
  if (claim === 'changed') {
    return c.json({ success: false, error: 'Someone else just updated this order. Refresh and try again.' }, 409);
  }

  let shiprocketOutcome: 'created' | 'partial' | 'failed' | 'skipped' = 'skipped';
  let pickupScheduled = false;
  const nowShipped = changing && status === 'SHIPPED';
  const currentTracking = tracking !== undefined ? tracking : existing.trackingNumber;

  if (nowShipped && process.env.SHIPROCKET_PICKUP_LOCATION && !currentTracking && !existing.shiprocketShipmentId) {
    // Optional: if Shiprocket is not set up or refuses, staff add the tracking number by hand.
    const shipment = await createShipment({
      orderNumber: existing.orderNumber,
      createdAt: existing.createdAt,
      subtotal: existing.subtotal,
      customerName: existing.contactName,
      customerEmail: existing.contactEmail,
      shippingAddress: existing.shippingAddress,
      items: existing.items.map((item) => ({
        productName: item.productName,
        sku: item.variant.sku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    });
    shiprocketOutcome = !shipment ? 'failed' : shipment.trackingNumber ? 'created' : 'partial';
    if (shipment) {
      pickupScheduled = Boolean(shipment.trackingNumber && shipment.pickupScheduled);
      // Keep the booking reference, but don't replace tracking entered during the courier call.
      await prisma.$transaction(async (tx) => {
        await tx.order.update({ where: { id }, data: { shiprocketShipmentId: String(shipment.shipmentId) } });
        if (shipment.trackingNumber) {
          await tx.order.updateMany({
            where: { id, status: 'SHIPPED', trackingNumber: null },
            data: { trackingNumber: shipment.trackingNumber },
          });
        }
      });
    }
  }

  const order = await prisma.order.findUniqueOrThrow({ where: { id } });
  const trackingAdded = status === 'SHIPPED' && order.trackingNumber && order.trackingNumber !== existing.trackingNumber;
  if (order.status === 'SHIPPED' && (nowShipped || trackingAdded)) notifyShipped(id);

  await audit(c, 'ORDER_STATUS_UPDATED', id, { status, trackingNumber: order.trackingNumber, shiprocketOutcome, pickupScheduled });
  return c.json({ success: true, data: order, shiprocketOutcome, pickupScheduled });
});

adminOrderRoutes.post('/:id/cancel', async (c) => {
  const id = c.req.param('id');
  const { reason, confirmRefund, restock } = cancelOrderSchema.parse(await c.req.json());
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return c.json({ success: false, error: 'Order not found' }, 404);

  if (order.status === 'PENDING') {
    const outcome = await closeUnpaidOrder(id);
    if (outcome !== 'cancelled') {
      const error = {
        paid: 'This order has just been paid. Refresh to see it.',
        in_flight: 'A payment for this order is still being processed. Try again in a few minutes.',
        mismatch: 'This order received a payment of the wrong amount. Refund it in the Razorpay dashboard, then cancel.',
        unreachable: "Razorpay can't be reached, so we can't tell whether this order was paid. Try again shortly.",
        not_open: 'This order has already been closed. Refresh to see it.',
      }[outcome];
      return c.json({ success: false, error }, outcome === 'unreachable' ? 503 : 409);
    }
    await audit(c, 'ORDER_CANCELLED', id, { reason, paid: false });
    return c.json({ success: true, data: await prisma.order.findUniqueOrThrow({ where: { id } }) });
  }

  if (order.status !== 'PROCESSING' && order.status !== 'CONFIRMED') {
    return c.json({ success: false, error: `An order that is ${order.status} cannot be cancelled.` }, 400);
  }
  if (confirmRefund !== true || typeof restock !== 'boolean') {
    return c.json({ success: false, error: 'Confirm the refund and choose whether the items go back into stock.' }, 400);
  }

  // Flagged for refund in the same step, so a crash or refused refund can never hide the debt.
  const cancelled = await prisma.$transaction(async (tx) => {
    const result = await tx.order.updateMany({
      where: { id, status: { in: ['PROCESSING', 'CONFIRMED'] } },
      data: { status: 'CANCELLED', refundNeeded: true },
    });
    if (result.count && restock) await restockItems(tx, id);
    return result.count > 0;
  });
  if (!cancelled) return c.json({ success: false, error: 'Someone else just updated this order. Refresh and try again.' }, 409);
  notifyCancelled(id);

  let refundError: string | undefined;
  try {
    await issueRefund({ orderId: id, issuedById: c.get('user').id, reason });
  } catch (err) {
    if (!(err instanceof RefundError)) throw err;
    refundError = err.message;
  }
  await audit(c, 'ORDER_CANCELLED', id, { reason, paid: true, restock, refundError });
  return c.json({ success: true, data: await prisma.order.findUniqueOrThrow({ where: { id } }), refundError });
});

adminOrderRoutes.post('/:id/refund', async (c) => {
  const id = c.req.param('id');
  const { amount, reason, restockItemIds } = refundSchema.parse(await c.req.json());
  try {
    const refund = await issueRefund({ orderId: id, issuedById: c.get('user').id, amount, reason, restockItemIds });
    await audit(c, 'ORDER_REFUNDED', id, { amount: refund.amount, reason, restockItemIds, razorpayRefundId: refund.razorpayRefundId });
    return c.json({ success: true, data: refund }, 201);
  } catch (err) {
    if (!(err instanceof RefundError)) throw err;
    if (err.status === 502) await audit(c, 'ORDER_REFUND_NOT_CONFIRMED', id, { amount, reason, restockItemIds, error: err.message });
    return c.json({ success: false, error: err.message }, err.status);
  }
});

/** Staff have dealt with the payment in the Razorpay dashboard. */
adminOrderRoutes.post('/:id/resolve-payment', async (c) => {
  const id = c.req.param('id');
  const { note } = resolvePaymentIssueSchema.parse(await c.req.json());
  const order = await prisma.order.findUnique({ where: { id }, select: { paymentIssue: true } });
  const resolved = await prisma.order.updateMany({
    where: { id, refundNeeded: true },
    data: { refundNeeded: false, paymentIssue: null },
  });
  if (!resolved.count) return c.json({ success: false, error: 'This order has no payment to resolve.' }, 409);
  await audit(c, 'ORDER_PAYMENT_RESOLVED', id, { note, paymentIssue: order?.paymentIssue });
  return c.json({ success: true });
});

adminOrderRoutes.post('/:id/resend-confirmation', async (c) => {
  const id = c.req.param('id');
  const order = await prisma.order.findUnique({ where: { id }, select: { paymentStatus: true, status: true } });
  if (order?.paymentStatus !== 'PAID' || order.status === 'CANCELLED') {
    return c.json({ success: false, error: 'Only a paid order has a confirmation to send.' }, 400);
  }
  resendConfirmation(id);
  await audit(c, 'ORDER_CONFIRMATION_RESENT', id, {});
  return c.json({ success: true });
});

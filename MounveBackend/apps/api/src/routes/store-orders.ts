import { Hono } from 'hono';
import { prisma } from '@mounve/db';
import { toPaise } from '@mounve/shared';
import { orderIdFromAccessToken } from '../lib/tokens';

export const storeOrderRoutes = new Hono();

/** What a guest sees through their private link. Amounts in paise; no internal or payment IDs. */
storeOrderRoutes.get('/:token', async (c) => {
  const id = orderIdFromAccessToken(c.req.param('token'));
  const order = id
    ? await prisma.order.findUnique({
        where: { id },
        include: { items: true, shippingAddress: true, refunds: { where: { status: { not: 'FAILED' } } } },
      })
    : null;
  if (!order) return c.json({ success: false, code: 'ORDER_NOT_FOUND', error: 'Order not found.' }, 404);

  const { name, phone, line1, line2, city, state, postalCode } = order.shippingAddress;
  return c.json({
    success: true,
    data: {
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
      status: order.status,
      paymentStatus: order.paymentStatus,
      contact: { name: order.contactName, email: order.contactEmail, phone: order.contactPhone },
      address: { name, phone, line1, line2, city, state, postalCode },
      shippingMethod: order.shippingMethod,
      trackingNumber: order.trackingNumber,
      items: order.items.map((item) => ({
        productName: item.productName,
        size: item.size,
        color: item.color,
        quantity: item.quantity,
        unitPrice: toPaise(item.unitPrice),
        lineTotal: toPaise(item.total),
      })),
      subtotal: toPaise(order.subtotal),
      shipping: toPaise(order.shippingCost),
      gst: toPaise(order.tax),
      total: toPaise(order.total),
      refunded: order.refunds.reduce((sum, refund) => sum + toPaise(refund.amount), 0),
    },
  });
});

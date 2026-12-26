import crypto from 'node:crypto';
import { prisma, type Order } from '@mounve/db';
import { toPaise, toRupees, type CheckoutInput } from '@mounve/shared';
import { loadCartLines, subtotalOf, type PricedLine } from './cart';
import { log } from './logger';
import { checkPendingPayment, closeUnpaidOrder } from './order-payment';
import { buildQuote, loadPricingSettings, priceOrder, type PricingSettings } from './pricing';
import { razorpay } from './razorpay';

/** An expected checkout failure. `message` is shown to the shopper. */
export class CheckoutError extends Error {
  constructor(
    public readonly status: 400 | 409 | 503,
    public readonly code: string,
    message: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

// Unpaid orders expire at two hours; one this old is replaced rather than reopened.
const REUSE_LIMIT_MS = 90 * 60 * 1000;

const tryAgain = () => new CheckoutError(409, 'TRY_AGAIN', 'Something changed while you were checking out. Please try again.');

const newOrderNumber = () =>
  `MV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

/** Prices the bag, or explains why it cannot be bought as the shopper last saw it. */
function priceBag(lines: PricedLine[], input: CheckoutInput, settings: PricingSettings) {
  if (!lines.length) throw new CheckoutError(400, 'EMPTY', 'Your bag is empty.');
  const gone = lines.find((line) => !line.isActive);
  if (gone) {
    throw new CheckoutError(409, 'UNAVAILABLE', `${gone.productName} is no longer available. Please remove it from your bag.`);
  }
  const subtotal = subtotalOf(lines);
  const price = priceOrder(subtotal, input.shippingMethod, settings);
  if (price.total !== input.expectedTotal) {
    throw new CheckoutError(409, 'TOTAL_CHANGED', 'The total has changed. Please check it before paying.', {
      quote: buildQuote(subtotal, settings),
    });
  }
  const fingerprint = crypto
    .createHash('sha256')
    .update(
      JSON.stringify([
        lines.map((l) => [l.variantId, l.quantity, l.unitPrice]).sort(),
        input.contact.name, input.contact.email, input.contact.phone,
        input.address.line1, input.address.line2 ?? '', input.address.city, input.address.state, input.address.postalCode,
        input.shippingMethod, price.total,
      ]),
    )
    .digest('hex');
  return { price, fingerprint };
}

const canReuse = (order: Order, fingerprint: string) =>
  order.checkoutFingerprint === fingerprint && Date.now() - order.createdAt.getTime() < REUSE_LIMIT_MS;

/** Creates the order and reserves its stock in one transaction, or returns the bag's matching open order. */
async function reserveOrder(cartId: string, input: CheckoutInput, settings: PricingSettings, idempotencyKey: string | null) {
  return prisma.$transaction(async (tx) => {
    // Serialises checkouts of one bag, so two clicks cannot reserve stock twice.
    await tx.$queryRaw`SELECT id FROM "Cart" WHERE id = ${cartId} FOR UPDATE`;
    const lines = await loadCartLines(tx, cartId);
    const { price, fingerprint } = priceBag(lines, input, settings);

    const open = await tx.order.findFirst({ where: { cartId, status: 'PENDING' } });
    if (open) {
      if (open.refundNeeded || open.paymentIssue) throw tryAgain();
      if (canReuse(open, fingerprint)) return open;
      throw tryAgain();
    }

    // A fixed order stops two bags holding the same variants from deadlocking.
    for (const line of [...lines].sort((a, b) => (a.variantId < b.variantId ? -1 : 1))) {
      // Checks and takes stock in one statement, so the last unit is sold once.
      const taken = await tx.productVariant.updateMany({
        where: { id: line.variantId, stock: { gte: line.quantity } },
        data: { stock: { decrement: line.quantity } },
      });
      if (!taken.count) {
        throw new CheckoutError(
          409,
          'OUT_OF_STOCK',
          `${line.productName} (${line.color}, ${line.size}) doesn't have enough stock for your bag.`,
          { variantId: line.variantId },
        );
      }
    }

    return tx.order.create({
      data: {
        orderNumber: newOrderNumber(),
        cartId,
        checkoutFingerprint: fingerprint,
        idempotencyKey,
        contactName: input.contact.name,
        contactEmail: input.contact.email,
        contactPhone: input.contact.phone,
        subtotal: toRupees(price.subtotal),
        shippingCost: toRupees(price.shipping),
        tax: toRupees(price.gst),
        total: toRupees(price.total),
        shippingMethod: input.shippingMethod,
        shippingAddress: { create: { name: input.contact.name, phone: input.contact.phone, ...input.address, country: 'IN' } },
        items: {
          create: lines.map((line) => ({
            productId: line.productId,
            variantId: line.variantId,
            productName: line.productName,
            productImage: line.productImage,
            size: line.size,
            color: line.color,
            quantity: line.quantity,
            unitPrice: toRupees(line.unitPrice),
            total: toRupees(line.lineTotal),
          })),
        },
      },
    });
  });
}

// Share concurrent Pay clicks within this API process. The conditional write below
// remains authoritative when separate instances race.
const creating = new Map<string, Promise<Order>>();

function ensureRazorpayOrder(order: Order): Promise<Order> {
  if (order.razorpayOrderId) return Promise.resolve(order);
  const pending = creating.get(order.id);
  if (pending) return pending;
  const request = createGatewayOrder(order).finally(() => creating.delete(order.id));
  creating.set(order.id, request);
  return request;
}

async function createGatewayOrder(order: Order): Promise<Order> {
  // A previous request may have completed after this caller reserved the bag.
  const fresh = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  if (fresh.status !== 'PENDING' || fresh.refundNeeded || fresh.paymentIssue) throw tryAgain();
  if (fresh.razorpayOrderId) return fresh;
  let created: { id: string };
  try {
    created = await razorpay.orders.create({
      amount: toPaise(order.total),
      currency: 'INR',
      receipt: order.orderNumber,
      payment_capture: true,
      notes: { orderId: order.id },
    });
  } catch (err) {
    // The order stays open, so pressing Pay again picks it up from here.
    log.error({ err, orderId: order.id }, 'Could not create a Razorpay order');
    throw new CheckoutError(503, 'PAYMENT_UNAVAILABLE', "We couldn't reach the payment service. You haven't been charged. Please try again.");
  }
  await prisma.order.updateMany({
    where: { id: order.id, razorpayOrderId: null, status: 'PENDING' },
    data: { razorpayOrderId: created.id },
  });
  // Another request may have attached one first; both shoppers' tabs must use the same one.
  const current = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  if (current.status !== 'PENDING' || current.refundNeeded || current.paymentIssue || !current.razorpayOrderId) throw tryAgain();
  return current;
}

export type CheckoutResult = { status: 'pay' | 'paid'; order: Order };

export async function startCheckout(cartId: string, input: CheckoutInput, key: string | null): Promise<CheckoutResult> {
  const earlier = key ? await prisma.order.findUnique({ where: { idempotencyKey: key } }) : null;
  if (earlier && earlier.cartId !== cartId) throw new CheckoutError(400, 'BAD_KEY', 'Please refresh the page and try again.');
  // The bag is emptied on payment, so a repeated request must be answered before looking at it.
  if (earlier?.paymentStatus === 'PAID' && earlier.status !== 'CANCELLED') return { status: 'paid', order: earlier };

  const settings = await loadPricingSettings();
  const { fingerprint } = priceBag(await loadCartLines(prisma, cartId), input, settings);

  const open = await prisma.order.findFirst({ where: { cartId, status: 'PENDING' } });
  if (open) {
    const outcome = canReuse(open, fingerprint)
      ? await checkPendingPayment(open)
      : await closeUnpaidOrder(open.id);
    switch (outcome) {
      case 'paid':
        return { status: 'paid', order: open };
      case 'in_flight':
        throw new CheckoutError(409, 'PAYMENT_IN_PROGRESS', 'Your last payment is still being processed. Please wait a few minutes before trying again.');
      case 'mismatch':
        throw new CheckoutError(409, 'PAYMENT_PROBLEM', "There's a problem with your last payment. Please contact us before trying again.");
      case 'unreachable':
        throw new CheckoutError(503, 'PAYMENT_UNAVAILABLE', "We couldn't reach the payment service. Please try again.");
    }
  }

  const order = await reserveOrder(cartId, input, settings, earlier ? null : key);
  return { status: 'pay', order: await ensureRazorpayOrder(order) };
}

import { prisma } from '@mounve/db';
import { log } from './logger';
import { closeUnpaidOrder } from './order-payment';
import { reconcileRefunds } from './refunds';

const EXPIRE_AFTER_MS = 2 * 60 * 60 * 1000;
const BAG_LIFETIME_MS = 60 * 24 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 10 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 60 * 1000;

/** Closes abandoned checkouts and frees their stock. Returns how many were cancelled. */
export async function expireUnpaidOrders(): Promise<number> {
  const stale = await prisma.order.findMany({
    where: { status: 'PENDING', createdAt: { lt: new Date(Date.now() - EXPIRE_AFTER_MS) } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  let cancelled = 0;
  for (const { id } of stale) {
    try {
      const outcome = await closeUnpaidOrder(id);
      if (outcome === 'cancelled') cancelled++;
      else log.info({ orderId: id, outcome }, 'Old unpaid order not cancelled');
    } catch (err) {
      // One bad order must not stop the rest from being freed.
      log.error({ err, orderId: id }, 'Failed to expire an order');
    }
  }
  return cancelled;
}

export async function sweep(): Promise<void> {
  await expireUnpaidOrders();
  await reconcileRefunds();
  await prisma.cart.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - BAG_LIFETIME_MS) } } });
}

/** Called from index.ts, not app.ts, so it never runs in tests. */
export function startSweeper(): void {
  const run = () => void sweep().catch((err) => log.error({ err }, 'Order sweep failed'));
  setTimeout(run, FIRST_SWEEP_DELAY_MS).unref();
  setInterval(run, SWEEP_INTERVAL_MS).unref();
}

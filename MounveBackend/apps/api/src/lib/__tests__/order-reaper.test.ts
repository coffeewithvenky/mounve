import { afterEach, expect, it, vi } from 'vitest';
import { startSweeper, sweep } from '../order-reaper';

const { orders, refunds, carts } = vi.hoisted(() => ({
  orders: vi.fn().mockResolvedValue([]),
  refunds: vi.fn(),
  carts: vi.fn(),
}));
vi.mock('@mounve/db', () => ({
  prisma: { order: { findMany: orders }, cart: { deleteMany: carts } },
}));
vi.mock('../order-payment', () => ({ closeUnpaidOrder: vi.fn() }));
vi.mock('../refunds', () => ({ reconcileRefunds: refunds }));

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it('still checks refunds and carts when expiry fails, and reports the failure', async () => {
  orders.mockRejectedValueOnce(new Error('expiry failed'));
  await expect(sweep()).rejects.toThrow();
  expect(refunds).toHaveBeenCalledOnce();
  expect(carts).toHaveBeenCalledOnce();
});

it('skips overlapping sweeps and resumes after a slow refund check', async () => {
  vi.useFakeTimers();
  let finish!: () => void;
  refunds.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
  startSweeper();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(orders).toHaveBeenCalledTimes(1);
  finish();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(orders).toHaveBeenCalledTimes(2);
});

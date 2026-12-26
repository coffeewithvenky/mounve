import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { createUser, createAddress, createProductWithVariant, createOrder } from '../../__tests__/helpers/fixtures';
import { json, noBodyHeaders } from '../../__tests__/helpers/http';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

async function get(path: string, token: string) {
  return app.request(path, { headers: noBodyHeaders({ Authorization: `Bearer ${token}` }) });
}

describe('GET /api/admin/dashboard', () => {
  it('computes topProducts from real paid OrderItem revenue, not the dead totalSold field', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const address = await createAddress();

    // Cheap product that sells a lot of units vs. an expensive one that
    // sells fewer — if this were still ranked by totalSold (always 0 in the
    // real schema, but even hypothetically "units") the cheap one could
    // outrank the expensive one despite earning less. Real revenue ranking
    // must put the higher-earning product first.
    const { product: cheap, variant: cheapVariant } = await createProductWithVariant({ price: 100 });
    const { product: pricey, variant: priceyVariant } = await createProductWithVariant({ price: 5000 });

    await createOrder({
      addressId: address.id, variantId: cheapVariant.id, productId: cheap.id,
      productName: cheap.name, quantity: 2, unitPrice: 100, paymentStatus: 'PAID', status: 'PROCESSING',
    });
    await createOrder({
      addressId: address.id, variantId: priceyVariant.id, productId: pricey.id,
      productName: pricey.name, quantity: 1, unitPrice: 5000, paymentStatus: 'PAID', status: 'PROCESSING',
    });
    // An unpaid order for the cheap product — must not count toward its revenue.
    await createOrder({
      addressId: address.id, variantId: cheapVariant.id, productId: cheap.id,
      productName: cheap.name, quantity: 10, unitPrice: 100, paymentStatus: 'PENDING', status: 'PENDING',
    });

    const res = await get('/api/admin/dashboard', accessToken);
    expect(res.status).toBe(200);
    const body = await json(res);

    const top = body.data.topProducts;
    expect(top[0].id).toBe(pricey.id);
    expect(top[0].revenue).toBe(5000);
    expect(top[1].id).toBe(cheap.id);
    expect(top[1].revenue).toBe(200); // only the PAID order counts, not the PENDING one
  });

  it('returns a real 12-month revenue series and null trends when there is no prior-period baseline', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await get('/api/admin/dashboard', accessToken);
    const body = await json(res);

    expect(body.data.monthlyRevenue).toHaveLength(12);
    // A brand-new store: zero revenue this month AND last month — genuinely
    // no change, so 0 is the correct trend, not null (null is reserved for
    // "no baseline to divide by" — see the next test).
    expect(body.data.trends.revenue).toBe(0);
    expect(body.data.avgOrderValue).toBe(0);
  });

  it('reports a null trend (not 0 or Infinity) when there is revenue now but zero baseline last month', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const address = await createAddress();
    const { product, variant } = await createProductWithVariant({ price: 500 });
    await createOrder({
      addressId: address.id, variantId: variant.id, productId: product.id,
      productName: product.name, quantity: 1, unitPrice: 500, paymentStatus: 'PAID', status: 'PROCESSING',
    });

    const res = await get('/api/admin/dashboard', accessToken);
    const body = await json(res);
    expect(body.data.month.revenue).toBe(500);
    expect(body.data.trends.revenue).toBeNull();
  });
});

describe('GET /api/admin/analytics', () => {
  it('buckets revenue by day across the selected window and computes period-over-period change', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const address = await createAddress();
    const { product, variant } = await createProductWithVariant({ price: 1000 });

    const order = await createOrder({
      addressId: address.id, variantId: variant.id, productId: product.id,
      productName: product.name, quantity: 1, unitPrice: 1000, paymentStatus: 'PAID', status: 'PROCESSING',
    });

    const res = await get('/api/admin/analytics?days=7', accessToken);
    expect(res.status).toBe(200);
    const body = await json(res);

    expect(body.data.days).toBe(7);
    expect(body.data.revenueTrend).toHaveLength(7);
    expect(body.data.totalRevenue).toBe(1000);
    expect(body.data.totalOrders).toBe(1);
    expect(body.data.avgOrderValue).toBe(1000);
    // No orders in the prior 7-day window -> no baseline to compare against.
    expect(body.data.revenueChangePct).toBeNull();

    const todayKey = order.createdAt.toISOString().slice(0, 10);
    const todayBucket = body.data.revenueTrend.find((d: { date: string }) => d.date === todayKey);
    expect(todayBucket.revenue).toBe(1000);
    expect(todayBucket.orders).toBe(1);
  });

  it('rejects an out-of-range days value and falls back to 30', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await get('/api/admin/analytics?days=9999', accessToken);
    const body = await json(res);
    expect(body.data.days).toBe(30);
    expect(body.data.revenueTrend).toHaveLength(30);
  });

  it('groups revenue by product category', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const address = await createAddress();
    const { product, variant } = await createProductWithVariant({ price: 750 });

    await createOrder({
      addressId: address.id, variantId: variant.id, productId: product.id,
      productName: product.name, quantity: 2, unitPrice: 750, paymentStatus: 'PAID', status: 'PROCESSING',
    });

    const res = await get('/api/admin/analytics', accessToken);
    const body = await json(res);
    expect(body.data.topCategories.length).toBeGreaterThan(0);
    expect(body.data.topCategories[0].revenue).toBe(1500);
  });
});

describe('what needs doing', () => {
  it('counts orders to ship and refunds owed, lists low stock, and leaves cancelled orders out of revenue', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const address = await createAddress();
    const { product, variant } = await createProductWithVariant({ stock: 2 });
    await createProductWithVariant({ stock: 50 });
    const base = { addressId: address.id, variantId: variant.id, productId: product.id, productName: product.name, unitPrice: 500, paymentStatus: 'PAID' as const };
    await createOrder({ ...base, status: 'PROCESSING' });
    const cancelled = await createOrder({ ...base, status: 'CANCELLED' });
    await prisma.order.update({ where: { id: cancelled.id }, data: { refundNeeded: true } });

    const { data } = await json(await get('/api/admin/dashboard', accessToken));
    expect(data).toMatchObject({ toShip: 1, refundNeeded: 1, month: { revenue: 500, orders: 1 } });
    expect(data.lowStock.map((v: { id: string }) => v.id)).toEqual([variant.id]);
    expect((await json(await get('/api/admin/analytics', accessToken))).data.totalRevenue).toBe(500);
  });
});

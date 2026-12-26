import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { createCartWithItem, createProductWithVariant } from '../../__tests__/helpers/fixtures';
import { store } from '../../__tests__/helpers/store';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const newBag = async (): Promise<string> => (await store('POST', '/cart')).body.token;

describe('storefront access', () => {
  it('refuses callers without the storefront key', async () => {
    expect((await app.request('/api/store/cart')).status).toBe(401);
    expect((await store('GET', '/cart', undefined, { headers: { 'X-Storefront-Key': 'wrong' } })).status).toBe(401);
  });

  it('limits each shopper separately, and ignores a claimed address without the key', async () => {
    const remaining = async (headers: Record<string, string>) =>
      Number((await app.request('/api/health', { headers })).headers.get('x-ratelimit-remaining'));
    const key = { 'X-Storefront-Key': 'test-storefront-key' };

    const first = await remaining({ ...key, 'X-Shopper-IP': '203.0.113.1' });
    expect(await remaining({ ...key, 'X-Shopper-IP': '203.0.113.1' })).toBe(first - 1);
    expect(await remaining({ ...key, 'X-Shopper-IP': '203.0.113.2' })).toBe(first);

    const direct = await remaining({ 'X-Forwarded-For': '198.51.100.7', 'X-Shopper-IP': '203.0.113.8' });
    expect(await remaining({ 'X-Forwarded-For': '198.51.100.7', 'X-Shopper-IP': '203.0.113.9' })).toBe(direct - 1);
  });
});

describe('guest bag', () => {
  it('stores only a hash of the token', async () => {
    const token = await newBag();
    const cart = await prisma.cart.findFirstOrThrow();
    expect(cart.tokenHash).not.toContain(token);
    expect((await store('GET', '/cart', undefined, { token })).body.data).toEqual({ lines: [], subtotal: 0 });
  });

  it('404s for an unknown bag', async () => {
    const res = await store('GET', '/cart', undefined, { token: 'nope' });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('CART_NOT_FOUND');
  });

  it('prices from the variant and ignores a product sent by the browser', async () => {
    const cheap = await createProductWithVariant({ price: 1 });
    const { product, variant } = await createProductWithVariant({ price: 1490 });
    const token = await newBag();
    const res = await store('POST', '/cart/items', { variantId: variant.id, quantity: 2, productId: cheap.product.id }, { token });
    expect(res.status).toBe(200);
    expect(res.body.data.subtotal).toBe(298000);
    expect(res.body.data.lines[0]).toMatchObject({ productSlug: product.slug, unitPrice: 149000, quantity: 2, available: true });
  });

  it('uses a variant price when there is one', async () => {
    const { variant } = await createProductWithVariant({ price: 1490 });
    await prisma.productVariant.update({ where: { id: variant.id }, data: { price: 1590.5 } });
    const res = await store('POST', '/cart/items', { variantId: variant.id, quantity: 1 }, { token: await newBag() });
    expect(res.body.data.subtotal).toBe(159050);
  });

  it('adds up simultaneous clicks', async () => {
    const { variant } = await createProductWithVariant();
    const token = await newBag();
    const clicks = await Promise.all([1, 1, 1].map((quantity) => store('POST', '/cart/items', { variantId: variant.id, quantity }, { token })));
    expect(clicks.map((r) => r.status)).toEqual([200, 200, 200]);
    expect((await store('GET', '/cart', undefined, { token })).body.data.lines[0].quantity).toBe(3);
  });

  it('refuses more than is in stock without revealing how many are left', async () => {
    const { variant } = await createProductWithVariant({ stock: 3 });
    const res = await store('POST', '/cart/items', { variantId: variant.id, quantity: 4 }, { token: await newBag() });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('OUT_OF_STOCK');
    expect(JSON.stringify(res.body)).not.toMatch(/\d/);
  });

  it('allows ten of an item and no more', async () => {
    const { variant } = await createProductWithVariant({ stock: 50 });
    const token = await newBag();
    expect((await store('POST', '/cart/items', { variantId: variant.id, quantity: 10 }, { token })).status).toBe(200);
    expect((await store('POST', '/cart/items', { variantId: variant.id, quantity: 1 }, { token })).body.code).toBe('QUANTITY_LIMIT');
  });

  it('lets a shopper reduce a line after stock has fallen, then remove it', async () => {
    const { product, variant } = await createProductWithVariant({ stock: 10 });
    const { cart, token } = await createCartWithItem({ productId: product.id, variantId: variant.id, quantity: 5 });
    await prisma.productVariant.update({ where: { id: variant.id }, data: { stock: 1 } });
    const line = `/cart/items/${cart.items[0]!.id}`;
    expect((await store('PATCH', line, { quantity: 6 }, { token })).status).toBe(409);
    const reduced = await store('PATCH', line, { quantity: 3 }, { token });
    expect(reduced.body.data.lines[0]).toMatchObject({ quantity: 3, available: false });
    expect((await store('PATCH', line, { quantity: 0 }, { token })).body.data.lines).toEqual([]);
  });

  it("cannot touch another shopper's bag", async () => {
    const { product, variant } = await createProductWithVariant();
    const { cart } = await createCartWithItem({ productId: product.id, variantId: variant.id });
    const res = await store('PATCH', `/cart/items/${cart.items[0]!.id}`, { quantity: 0 }, { token: await newBag() });
    expect(res.status).toBe(404);
    expect(await prisma.cartItem.count()).toBe(1);
  });

  it('refuses a product that is no longer sold', async () => {
    const { product, variant } = await createProductWithVariant();
    await prisma.product.update({ where: { id: product.id }, data: { isActive: false } });
    expect((await store('POST', '/cart/items', { variantId: variant.id, quantity: 1 }, { token: await newBag() })).status).toBe(404);
  });
});

it('allows removing a withdrawn item but refuses increases', async () => {
  const { product, variant } = await createProductWithVariant({ stock: 5 });
  const { cart, token } = await createCartWithItem({ productId: product.id, variantId: variant.id, quantity: 1 });
  await prisma.product.update({ where: { id: product.id }, data: { isActive: false } });
  const path = '/cart/items/' + cart.items[0]!.id;
  expect((await store('PATCH', path, { quantity: 2 }, { token })).body.code).toBe('UNAVAILABLE');
  expect((await store('PATCH', path, { quantity: 0 }, { token })).body.data.lines).toEqual([]);
});

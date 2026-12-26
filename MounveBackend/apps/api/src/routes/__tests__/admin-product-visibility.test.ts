import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import {
  createUser,
  createProductWithVariant,
  createAddress,
  createOrder,
  createCartWithItem,
} from '../../__tests__/helpers/fixtures';
import { json, jsonHeaders, noBodyHeaders } from '../../__tests__/helpers/http';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

async function listProducts(token: string, status?: string) {
  const qs = status ? `?status=${status}` : '';
  return app.request(`/api/admin/products${qs}`, {
    headers: noBodyHeaders({ Authorization: `Bearer ${token}` }),
  });
}

async function deleteProduct(token: string, id: string) {
  return app.request(`/api/admin/products/${id}`, {
    method: 'DELETE',
    headers: noBodyHeaders({ Authorization: `Bearer ${token}` }),
  });
}

async function patchProduct(token: string, id: string, data: Record<string, unknown>) {
  const body = JSON.stringify(data);
  return app.request(`/api/admin/products/${id}`, {
    method: 'PATCH',
    headers: jsonHeaders(body, { Authorization: `Bearer ${token}` }),
    body,
  });
}

describe('GET /api/admin/products — visibility', () => {
  it('includes both active and inactive products by default', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product: active } = await createProductWithVariant();
    const { product: inactive } = await createProductWithVariant();
    await prisma.product.update({ where: { id: inactive.id }, data: { isActive: false } });

    const res = await listProducts(accessToken);
    expect(res.status).toBe(200);
    const body = await json(res);
    const ids = body.data.map((p: { id: string }) => p.id);
    expect(ids).toContain(active.id);
    expect(ids).toContain(inactive.id);

    const inactiveRow = body.data.find((p: { id: string }) => p.id === inactive.id);
    expect(inactiveRow.isActive).toBe(false);
  });

  it('?status=active excludes inactive products', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product: active } = await createProductWithVariant();
    const { product: inactive } = await createProductWithVariant();
    await prisma.product.update({ where: { id: inactive.id }, data: { isActive: false } });

    const res = await listProducts(accessToken, 'active');
    const body = await json(res);
    const ids = body.data.map((p: { id: string }) => p.id);
    expect(ids).toContain(active.id);
    expect(ids).not.toContain(inactive.id);
  });

  it('?status=inactive excludes active products', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product: active } = await createProductWithVariant();
    const { product: inactive } = await createProductWithVariant();
    await prisma.product.update({ where: { id: inactive.id }, data: { isActive: false } });

    const res = await listProducts(accessToken, 'inactive');
    const body = await json(res);
    const ids = body.data.map((p: { id: string }) => p.id);
    expect(ids).toContain(inactive.id);
    expect(ids).not.toContain(active.id);
  });
});

describe('PATCH /api/admin/products/:id — isActive toggle', () => {
  it('deactivates an active product', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product } = await createProductWithVariant();

    const res = await patchProduct(accessToken, product.id, { isActive: false });
    expect(res.status).toBe(200);
    expect((await json(res)).data.isActive).toBe(false);

    const stored = await prisma.product.findUnique({ where: { id: product.id } });
    expect(stored?.isActive).toBe(false);
  });

  it('reactivates a previously deactivated product — the actual gap being closed', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product } = await createProductWithVariant();
    await prisma.product.update({ where: { id: product.id }, data: { isActive: false } });

    const res = await patchProduct(accessToken, product.id, { isActive: true });
    expect(res.status).toBe(200);
    expect((await json(res)).data.isActive).toBe(true);

    const stored = await prisma.product.findUnique({ where: { id: product.id } });
    expect(stored?.isActive).toBe(true);
  });

  it('leaves isActive untouched when the field is omitted from a normal field edit', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product } = await createProductWithVariant();

    const res = await patchProduct(accessToken, product.id, { name: 'Renamed' });
    expect(res.status).toBe(200);

    const stored = await prisma.product.findUnique({ where: { id: product.id } });
    expect(stored?.name).toBe('Renamed');
    expect(stored?.isActive).toBe(true);
  });
});

describe('DELETE /api/admin/products/:id — real, permanent delete', () => {
  it('actually removes the product row when there is no order history', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product } = await createProductWithVariant();

    const res = await deleteProduct(accessToken, product.id);
    expect(res.status).toBe(200);
    expect((await json(res)).success).toBe(true);

    const stored = await prisma.product.findUnique({ where: { id: product.id } });
    expect(stored).toBeNull();
  });

  it('cascades to variants and images', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product, variant } = await createProductWithVariant();

    const res = await deleteProduct(accessToken, product.id);
    expect(res.status).toBe(200);

    expect(await prisma.productVariant.findUnique({ where: { id: variant.id } })).toBeNull();
    expect(await prisma.productImage.findMany({ where: { productId: product.id } })).toHaveLength(0);
  });

  it('clears a customer\'s open cart item for the product rather than failing', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product, variant } = await createProductWithVariant();
    await createCartWithItem({ productId: product.id, variantId: variant.id });

    const res = await deleteProduct(accessToken, product.id);
    expect(res.status).toBe(200);

    expect(await prisma.cartItem.findMany({ where: { productId: product.id } })).toHaveLength(0);
  });

  it('refuses to delete a product that appears in a real order, and preserves the order', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const address = await createAddress();
    const { product, variant } = await createProductWithVariant();
    const order = await createOrder({
      addressId: address.id,
      variantId: variant.id,
      productId: product.id,
      productName: product.name,
    });

    const res = await deleteProduct(accessToken, product.id);
    expect(res.status).toBe(400);
    const body = await json(res);
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/order item/i);

    // Nothing was touched — product and order both still exist intact.
    expect(await prisma.product.findUnique({ where: { id: product.id } })).not.toBeNull();
    expect(await prisma.order.findUnique({ where: { id: order.id } })).not.toBeNull();
  });

  it('returns 404 for a nonexistent product', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await deleteProduct(accessToken, 'does-not-exist');
    expect(res.status).toBe(404);
  });
});

describe('editing a product', () => {
  it('can end a sale', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product } = await createProductWithVariant();
    const edit = async (change: object) => {
      const body = JSON.stringify(change);
      const headers = jsonHeaders(body, { Authorization: `Bearer ${accessToken}` });
      return json(await app.request(`/api/admin/products/${product.id}`, { method: 'PATCH', headers, body }));
    };
    expect((await edit({ compareAtPrice: 999 })).data.compareAtPrice).toBe(999);
    expect((await edit({ compareAtPrice: null })).data.compareAtPrice).toBeNull();
  });
});

describe('editing a variant', () => {
  it('cannot overwrite stock sold since the form was opened, and can drop a special price', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product, variant } = await createProductWithVariant({ stock: 5 });
    const edit = (change: object) => {
      const body = JSON.stringify(change);
      return app.request(`/api/admin/products/${product.id}/variants/${variant.id}`, {
        method: 'PATCH',
        headers: jsonHeaders(body, { Authorization: `Bearer ${accessToken}` }),
        body,
      });
    };
    expect((await edit({ stock: 9 })).status).toBe(400);
    await prisma.productVariant.update({ where: { id: variant.id }, data: { stock: 3 } });
    expect((await edit({ stock: 9, expectedStock: 5 })).status).toBe(409);
    expect((await edit({ stock: 9, expectedStock: 3, price: 599 })).status).toBe(200);
    expect((await edit({ price: null })).status).toBe(200);
    expect(await prisma.productVariant.findUnique({ where: { id: variant.id } })).toMatchObject({ stock: 9, price: null });
  });
});

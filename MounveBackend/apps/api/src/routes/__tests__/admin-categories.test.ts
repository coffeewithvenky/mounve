import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { createUser, createProductWithVariant } from '../../__tests__/helpers/fixtures';
import { json, jsonHeaders, noBodyHeaders } from '../../__tests__/helpers/http';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

async function createCategory(token: string, data: Record<string, unknown>) {
  const body = JSON.stringify(data);
  return app.request('/api/admin/categories', {
    method: 'POST',
    headers: jsonHeaders(body, { Authorization: `Bearer ${token}` }),
    body,
  });
}

async function updateCategory(token: string, id: string, data: Record<string, unknown>) {
  const body = JSON.stringify(data);
  return app.request(`/api/admin/categories/${id}`, {
    method: 'PATCH',
    headers: jsonHeaders(body, { Authorization: `Bearer ${token}` }),
    body,
  });
}

async function deleteCategory(token: string, id: string) {
  return app.request(`/api/admin/categories/${id}`, {
    method: 'DELETE',
    headers: noBodyHeaders({ Authorization: `Bearer ${token}` }),
  });
}

describe('POST /api/admin/categories', () => {
  it('creates a category and appends it to the end of the display order', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    await prisma.category.create({ data: { name: 'Essentials', slug: 'essentials', order: 0 } });

    const res = await createCategory(accessToken, {
      name: 'Winter Drops',
      slug: 'winter-drops',
      description: 'Cold-weather pieces.',
    });
    expect(res.status).toBe(201);

    const body = await json(res);
    expect(body.data.name).toBe('Winter Drops');
    expect(body.data.order).toBe(1);

    const stored = await prisma.category.findUnique({ where: { slug: 'winter-drops' } });
    expect(stored).not.toBeNull();
  });

  it('defaults to order 0 for the very first category', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await createCategory(accessToken, { name: 'Essentials', slug: 'essentials' });
    expect(res.status).toBe(201);
    expect((await json(res)).data.order).toBe(0);
  });

  it('rejects a duplicate name', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    await prisma.category.create({ data: { name: 'Essentials', slug: 'essentials', order: 0 } });

    const res = await createCategory(accessToken, { name: 'Essentials', slug: 'essentials-2' });
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/already exists/i);
  });

  it('rejects a duplicate slug even with a different name', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    await prisma.category.create({ data: { name: 'Essentials', slug: 'essentials', order: 0 } });

    const res = await createCategory(accessToken, { name: 'Basics', slug: 'essentials' });
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/already exists/i);
  });

  it('rejects an invalid slug format', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await createCategory(accessToken, { name: 'Winter Drops', slug: 'Winter Drops!' });
    expect(res.status).toBe(400);
  });

  it('rejects a non-admin user', async () => {
    const { accessToken } = await createUser({ role: 'CUSTOMER' });
    const res = await createCategory(accessToken, { name: 'Winter Drops', slug: 'winter-drops' });
    expect(res.status).toBe(403);

    const stored = await prisma.category.findUnique({ where: { slug: 'winter-drops' } });
    expect(stored).toBeNull();
  });

  it('rejects an unauthenticated request', async () => {
    const body = JSON.stringify({ name: 'Winter Drops', slug: 'winter-drops' });
    const res = await app.request('/api/admin/categories', {
      method: 'POST',
      headers: jsonHeaders(body),
      body,
    });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/admin/categories', () => {
  it('includes inactive categories and a product count, unlike the public endpoint', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    await prisma.category.create({ data: { name: 'Essentials', slug: 'essentials', order: 0 } });
    await prisma.category.create({ data: { name: 'Archived', slug: 'archived', order: 1, isActive: false } });

    const res = await app.request('/api/admin/categories', {
      headers: noBodyHeaders({ Authorization: `Bearer ${accessToken}` }),
    });
    expect(res.status).toBe(200);

    const body = await json(res);
    const names = body.data.map((c: { name: string }) => c.name);
    expect(names).toContain('Archived');
    expect(body.data.every((c: { _count: { products: number } }) => typeof c._count.products === 'number')).toBe(true);
  });
});

describe('PATCH /api/admin/categories/:id', () => {
  it('renames a category', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const category = await prisma.category.create({ data: { name: 'Essentials', slug: 'essentials', order: 0 } });

    const res = await updateCategory(accessToken, category.id, { name: 'Basics' });
    expect(res.status).toBe(200);
    expect((await json(res)).data.name).toBe('Basics');
  });

  it('rejects renaming to a name already used by another category', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    await prisma.category.create({ data: { name: 'Essentials', slug: 'essentials', order: 0 } });
    const other = await prisma.category.create({ data: { name: 'Oversized', slug: 'oversized', order: 1 } });

    const res = await updateCategory(accessToken, other.id, { name: 'Essentials' });
    expect(res.status).toBe(400);
  });

  it('404s for a nonexistent category', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const res = await updateCategory(accessToken, crypto.randomUUID(), { name: 'Whatever' });
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/admin/categories/:id', () => {
  it('deletes a category with no products in it', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const category = await prisma.category.create({ data: { name: 'Essentials', slug: 'essentials', order: 0 } });

    const res = await deleteCategory(accessToken, category.id);
    expect(res.status).toBe(200);

    const stored = await prisma.category.findUnique({ where: { id: category.id } });
    expect(stored).toBeNull();
  });

  it('refuses to delete a category that still has products assigned', async () => {
    const { accessToken } = await createUser({ role: 'ADMIN' });
    const { product } = await createProductWithVariant();

    const res = await deleteCategory(accessToken, product.categoryId);
    expect(res.status).toBe(400);
    expect((await json(res)).error).toMatch(/still assigned/i);

    const stored = await prisma.category.findUnique({ where: { id: product.categoryId } });
    expect(stored).not.toBeNull();
  });
});

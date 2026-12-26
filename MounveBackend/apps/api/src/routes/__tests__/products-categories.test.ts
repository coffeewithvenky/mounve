import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '@mounve/db';
import { app } from '../../app';
import { resetDb } from '../../__tests__/helpers/db';
import { json, noBodyHeaders } from '../../__tests__/helpers/http';

beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

describe('GET /api/products/categories', () => {
  it('counts only active products, not deactivated ones sitting in the same category', async () => {
    const category = await prisma.category.create({
      data: { name: 'Essentials', slug: 'essentials', order: 0 },
    });
    await prisma.product.create({
      data: {
        name: 'Active Tee',
        slug: 'active-tee',
        description: 'A real, purchasable product',
        price: 999,
        categoryId: category.id,
        isActive: true,
      },
    });
    await prisma.product.create({
      data: {
        name: 'Retired Tee',
        slug: 'retired-tee',
        description: 'A deactivated product no longer for sale',
        price: 999,
        categoryId: category.id,
        isActive: false,
      },
    });

    const res = await app.request('/api/products/categories', {
      headers: noBodyHeaders(),
    });
    expect(res.status).toBe(200);

    const body = await json(res);
    const essentials = body.data.find((c: { slug: string }) => c.slug === 'essentials');
    expect(essentials._count.products).toBe(1);
  });

  it('excludes inactive categories entirely', async () => {
    await prisma.category.create({
      data: { name: 'Archived', slug: 'archived', order: 0, isActive: false },
    });

    const res = await app.request('/api/products/categories', {
      headers: noBodyHeaders(),
    });
    const body = await json(res);
    expect(body.data.find((c: { slug: string }) => c.slug === 'archived')).toBeUndefined();
  });
});

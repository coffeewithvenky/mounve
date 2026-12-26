import { Hono } from 'hono';
import path from 'node:path';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { prisma, Prisma } from '@mounve/db';
import {
  categorySchema,
  createProductSchema,
  updateProductSchema,
  createVariantSchema,
  updateVariantSchema,
  createImageSchema,
  updateImageSchema,
  updateSettingsSchema,
  TAX_RATE,
  DEFAULT_SHIPPING_PRICES,
  FREE_SHIPPING_THRESHOLD,
} from '@mounve/shared';
import { requireAuth, requireAdmin } from '../middleware/auth';
import { createAuditLog } from '../lib/audit';
import {
  UPLOAD_DIR,
  ALLOWED_IMAGE_TYPES,
  UPLOADS_URL_PREFIX,
  ensureUploadDir,
  detectImageMimeType,
  getUploadDirSize,
  stripImageMetadata,
  MAX_TOTAL_UPLOAD_BYTES,
} from '../lib/uploads';
import { log } from '../lib/logger';
import { parsePagination } from '../lib/pagination';
import { getClientIp } from '../lib/request-ip';
import { getSetting, setSetting } from '../lib/settings';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8MB

// Used to unwind out of the upload transaction below with a 507 instead of
// falling through to a generic 500.
class UploadQuotaError extends Error {}

export const adminRoutes = new Hono();

adminRoutes.use('*', requireAuth());
adminRoutes.use('*', requireAdmin());

// Percentage change vs. a prior-period baseline, used across dashboard/
// analytics trend badges. Returns null (rather than a misleading number, or
// worse, Infinity/NaN) when there's no real baseline to compare against —
// the frontend renders that as "—" instead of a fake-looking arrow.
function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

// `Product.totalSold` is a schema field nobody ever writes to (grep the
// whole codebase — it's permanently 0), so ranking by it and multiplying by
// current price was never real revenue, just a plausible-looking formula
// over dead data. This computes actual top products directly from paid
// OrderItem rows instead — real revenue, real units sold, for whatever
// order window the caller scopes it to (all-time for the dashboard, a
// rolling window for analytics).
async function computeTopProducts(orderWhere: Prisma.OrderWhereInput, limit: number) {
  const grouped = await prisma.orderItem.groupBy({
    by: ['productId'],
    where: { order: orderWhere },
    _sum: { total: true, quantity: true },
    orderBy: { _sum: { total: 'desc' } },
    take: limit,
  });
  if (grouped.length === 0) return [];

  const products = await prisma.product.findMany({
    where: { id: { in: grouped.map((g) => g.productId) } },
    select: { id: true, name: true, category: { select: { name: true } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  return grouped.map((g) => ({
    id: g.productId,
    name: byId.get(g.productId)?.name || 'Deleted product',
    category: byId.get(g.productId)?.category?.name || '',
    revenue: g._sum.total || 0,
    unitsSold: g._sum.quantity || 0,
  }));
}

// Money kept. A cancelled order can be PAID while its refund is still to be sent.
const SALES = { paymentStatus: 'PAID', status: { not: 'CANCELLED' } } satisfies Prisma.OrderWhereInput;

// Variants with this many or fewer are listed on the dashboard.
const LOW_VARIANT_STOCK = 3;

/** Calendar day in the server's time zone, which production sets to India's. */
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Dashboard — quick-glance KPIs with real period-over-period trends.
adminRoutes.get('/dashboard', async (c) => {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);

  const [
    todayOrders,
    yesterdayOrderCount,
    monthOrders,
    lastMonthOrders,
    totalProducts,
    recentOrders,
    topProducts,
    yearOfPaidOrders,
    toShip,
    refundNeeded,
    lowStock,
  ] = await Promise.all([
    prisma.order.aggregate({ where: { ...SALES, createdAt: { gte: todayStart } }, _sum: { total: true }, _count: true }),
    prisma.order.count({ where: { ...SALES, createdAt: { gte: yesterdayStart, lt: todayStart } } }),
    prisma.order.aggregate({ where: { ...SALES, createdAt: { gte: monthStart } }, _sum: { total: true }, _count: true }),
    prisma.order.aggregate({ where: { ...SALES, createdAt: { gte: lastMonthStart, lt: monthStart } }, _sum: { total: true }, _count: true }),
    prisma.product.count({ where: { isActive: true } }),
    prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { items: true },
    }),
    computeTopProducts(SALES, 5),
    prisma.order.findMany({
      where: { ...SALES, createdAt: { gte: twelveMonthsAgo } },
      select: { total: true, createdAt: true },
    }),
    prisma.order.count({ where: { status: { in: ['PROCESSING', 'CONFIRMED'] }, refundNeeded: false } }),
    prisma.order.count({ where: { refundNeeded: true } }),
    prisma.productVariant.findMany({
      where: { stock: { lte: LOW_VARIANT_STOCK }, product: { isActive: true } },
      select: { id: true, size: true, color: true, colorHex: true, stock: true, product: { select: { id: true, name: true } } },
      orderBy: [{ stock: 'asc' }, { sku: 'asc' }],
      take: 12,
    }),
  ]);

  // Bucket into the last 12 calendar months (including the current one, to
  // date) — done in JS rather than a raw SQL date_trunc to stay consistent
  // with how every other aggregation in this file works, and because a
  // young store's order volume makes this trivial either way.
  const monthTotals = new Map<string, number>();
  for (const o of yearOfPaidOrders) {
    const key = `${o.createdAt.getFullYear()}-${String(o.createdAt.getMonth() + 1).padStart(2, '0')}`;
    monthTotals.set(key, (monthTotals.get(key) || 0) + o.total);
  }
  const monthlyRevenue = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return { month: key, revenue: monthTotals.get(key) || 0 };
  });

  const avgOrderValue = monthOrders._count > 0 ? (monthOrders._sum.total || 0) / monthOrders._count : 0;
  const lastMonthAvgOrderValue = lastMonthOrders._count > 0 ? (lastMonthOrders._sum.total || 0) / lastMonthOrders._count : 0;

  return c.json({
    success: true,
    data: {
      today: { revenue: todayOrders._sum.total || 0, orders: todayOrders._count },
      month: { revenue: monthOrders._sum.total || 0, orders: monthOrders._count },
      toShip,
      refundNeeded,
      lowStock,
      totalProducts,
      avgOrderValue,
      recentOrders,
      topProducts,
      monthlyRevenue,
      trends: {
        revenue: pctChange(monthOrders._sum.total || 0, lastMonthOrders._sum.total || 0),
        ordersToday: pctChange(todayOrders._count, yesterdayOrderCount),
        avgOrderValue: pctChange(avgOrderValue, lastMonthAvgOrderValue),
      },
    },
  });
});

// Analytics — a deeper, date-range-scoped view than the Dashboard: revenue
// trend over time, order status mix, and top categories/products for
// whatever window is selected (default last 30 days).
adminRoutes.get('/analytics', async (c) => {
  const daysParam = Number(c.req.query('days'));
  const days = ([7, 30, 90] as const).includes(daysParam as 7 | 30 | 90) ? (daysParam as 7 | 30 | 90) : 30;

  const now = new Date();
  const periodStart = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const priorPeriodStart = new Date(now.getTime() - days * 2 * 24 * 60 * 60 * 1000);

  const [periodOrders, priorPeriodRevenue, ordersByStatusRaw, categoryOrderItems, topProducts] =
    await Promise.all([
      prisma.order.findMany({
        where: { ...SALES, createdAt: { gte: periodStart } },
        select: { total: true, createdAt: true },
      }),
      prisma.order.aggregate({
        where: { ...SALES, createdAt: { gte: priorPeriodStart, lt: periodStart } },
        _sum: { total: true },
      }),
      prisma.order.groupBy({ by: ['status'], _count: true }),
      prisma.orderItem.findMany({
        where: { order: { ...SALES, createdAt: { gte: periodStart } } },
        select: { total: true, product: { select: { category: { select: { name: true } } } } },
      }),
      computeTopProducts({ ...SALES, createdAt: { gte: periodStart } }, 10),
    ]);

  const trendByDay = new Map<string, { revenue: number; orders: number }>();
  for (const o of periodOrders) {
    const key = dayKey(o.createdAt);
    const cur = trendByDay.get(key) || { revenue: 0, orders: 0 };
    cur.revenue += o.total;
    cur.orders += 1;
    trendByDay.set(key, cur);
  }
  const revenueTrend = Array.from({ length: days }, (_, i) => {
    const d = new Date(now.getTime() - (days - 1 - i) * 24 * 60 * 60 * 1000);
    const key = dayKey(d);
    const entry = trendByDay.get(key) || { revenue: 0, orders: 0 };
    return { date: key, revenue: entry.revenue, orders: entry.orders };
  });

  const totalRevenue = periodOrders.reduce((sum, o) => sum + o.total, 0);
  const totalOrders = periodOrders.length;
  const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  const categoryTotals = new Map<string, number>();
  for (const item of categoryOrderItems) {
    const name = item.product?.category?.name || 'Uncategorized';
    categoryTotals.set(name, (categoryTotals.get(name) || 0) + item.total);
  }
  const topCategories = Array.from(categoryTotals.entries())
    .map(([name, revenue]) => ({ name, revenue }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const ordersByStatus = ordersByStatusRaw.map((g) => ({ status: g.status, count: g._count }));

  return c.json({
    success: true,
    data: {
      days,
      totalRevenue,
      totalOrders,
      avgOrderValue,
      revenueChangePct: pctChange(totalRevenue, priorPeriodRevenue._sum.total || 0),
      revenueTrend,
      ordersByStatus,
      topCategories,
      topProducts,
    },
  });
});

// Category management — there was previously no way to create a category
// at all short of writing to the DB directly, which meant an admin adding a
// product outside the handful of categories seeded at launch had nowhere
// to put it.
adminRoutes.post('/categories', async (c) => {
  const user = c.get('user');
  const body = await c.req.json();
  const data = categorySchema.parse(body);

  const existing = await prisma.category.findFirst({
    where: { OR: [{ name: data.name }, { slug: data.slug }] },
  });
  if (existing) {
    return c.json({ success: false, error: 'A category with this name or slug already exists' }, 400);
  }

  // New categories go at the end of the display order rather than all
  // defaulting to 0 and needing a manual reorder every time.
  const { _max } = await prisma.category.aggregate({ _max: { order: true } });

  let category;
  try {
    category = await prisma.category.create({
      data: { ...data, order: (_max.order ?? -1) + 1 },
    });
  } catch (err: any) {
    // The findFirst check above isn't airtight against two admins
    // submitting the same name/slug within the same instant.
    if (err?.code === 'P2002') {
      return c.json({ success: false, error: 'A category with this name or slug already exists' }, 400);
    }
    throw err;
  }

  await createAuditLog({
    userId: user.id,
    action: 'CATEGORY_CREATED',
    entity: 'category',
    entityId: category.id,
    details: { name: category.name },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: category }, 201);
});

// Admin-only listing (includes inactive categories, which the public
// GET /api/products/categories deliberately excludes) with a product count
// so the UI can warn before a delete that would fail anyway.
adminRoutes.get('/categories', async (c) => {
  const categories = await prisma.category.findMany({
    orderBy: { order: 'asc' },
    include: { _count: { select: { products: true } } },
  });
  return c.json({ success: true, data: categories });
});

adminRoutes.on(['PUT', 'PATCH'], '/categories/:id', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const body = await c.req.json();
  const data = categorySchema.partial().parse(body);

  const existing = await prisma.category.findUnique({ where: { id } });
  if (!existing) {
    return c.json({ success: false, error: 'Category not found' }, 404);
  }

  if (data.name || data.slug) {
    const conflict = await prisma.category.findFirst({
      where: {
        id: { not: id },
        OR: [...(data.name ? [{ name: data.name }] : []), ...(data.slug ? [{ slug: data.slug }] : [])],
      },
    });
    if (conflict) {
      return c.json({ success: false, error: 'A category with this name or slug already exists' }, 400);
    }
  }

  let category;
  try {
    category = await prisma.category.update({ where: { id }, data });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return c.json({ success: false, error: 'A category with this name or slug already exists' }, 400);
    }
    throw err;
  }

  await createAuditLog({
    userId: user.id,
    action: 'CATEGORY_UPDATED',
    entity: 'category',
    entityId: id,
    details: data,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: category });
});

adminRoutes.delete('/categories/:id', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');

  const existing = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { products: true } } },
  });
  if (!existing) {
    return c.json({ success: false, error: 'Category not found' }, 404);
  }

  // No onDelete cascade on Product.categoryId on purpose — a category with
  // products still in it should never silently disappear out from under
  // them. Checked up front (clearer message) and still caught below (the
  // real backstop against a product being assigned to it between the check
  // and the delete).
  if (existing._count.products > 0) {
    return c.json({
      success: false,
      error: `Cannot delete "${existing.name}" — ${existing._count.products} product(s) are still assigned to it. Move or delete those first.`,
    }, 400);
  }

  try {
    await prisma.category.delete({ where: { id } });
  } catch (err: any) {
    if (err?.code === 'P2003') {
      return c.json({
        success: false,
        error: `Cannot delete "${existing.name}" — products are still assigned to it.`,
      }, 400);
    }
    throw err;
  }

  await createAuditLog({
    userId: user.id,
    action: 'CATEGORY_DELETED',
    entity: 'category',
    entityId: id,
    details: { name: existing.name },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, message: 'Category deleted' });
});

// Product management
const LOW_STOCK_THRESHOLD = 20;

adminRoutes.get('/products', async (c) => {
  const { page, limit } = parsePagination(c.req.query(), 100);

  // Used to unconditionally filter to isActive: true, which meant clicking
  // "Delete" (a soft-delete — see the DELETE route below) made a product
  // disappear from the admin's own list forever, with no way to see it
  // again or bring it back short of a direct database edit. Defaults to
  // showing everything now; ?status=active or ?status=inactive narrows it.
  const statusParam = c.req.query('status');
  const where = statusParam === 'active' ? { isActive: true }
    : statusParam === 'inactive' ? { isActive: false }
    : {};

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: {
        category: { select: { name: true } },
        images: { orderBy: { order: 'asc' }, take: 1 },
        variants: { select: { sku: true, stock: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.product.count({ where }),
  ]);

  const data = products.map((p: any) => {
    const stock = p.variants.reduce((sum: number, v: any) => sum + v.stock, 0);
    const status = stock === 0 ? 'Out of Stock' : stock <= LOW_STOCK_THRESHOLD ? 'Low Stock' : 'Active';

    return {
      id: p.id,
      name: p.name,
      categoryId: p.categoryId,
      category: p.category?.name || '',
      price: p.price,
      compareAtPrice: p.compareAtPrice,
      stock,
      status,
      isActive: p.isActive,
      image: p.images[0]?.url || '',
      sku: p.variants[0]?.sku || '',
      slug: p.slug,
      description: p.description,
    };
  });

  return c.json({ success: true, data, total, page, totalPages: Math.ceil(total / limit) });
});

adminRoutes.get('/products/:id', async (c) => {
  const id = c.req.param('id');

  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      category: { select: { id: true, name: true } },
      images: { orderBy: { order: 'asc' } },
      variants: { orderBy: [{ size: 'asc' }, { color: 'asc' }] },
    },
  });

  if (!product) {
    return c.json({ success: false, error: 'Product not found' }, 404);
  }

  return c.json({ success: true, data: product });
});

adminRoutes.post('/products', async (c) => {
  const user = c.get('user');
  const body = await c.req.json();
  const data = createProductSchema.parse(body);

  const existing = await prisma.product.findUnique({ where: { slug: data.slug } });
  if (existing) {
    return c.json({ success: false, error: 'Product slug already exists' }, 400);
  }

  const product = await prisma.product.create({ data });

  await createAuditLog({
    userId: user.id,
    action: 'PRODUCT_CREATED',
    entity: 'product',
    entityId: product.id,
    details: { name: product.name },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: product }, 201);
});

// Accepts both PUT and PATCH — the admin UI uses PATCH for edits.
adminRoutes.on(['PUT', 'PATCH'], '/products/:id', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const body = await c.req.json();
  const data: Record<string, unknown> = updateProductSchema.parse(body);

  const product = await prisma.product.update({ where: { id }, data });

  await createAuditLog({
    userId: user.id,
    action: 'PRODUCT_UPDATED',
    entity: 'product',
    entityId: id,
    details: data,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: product });
});

// A real, permanent delete — separate from the isActive toggle above. That
// toggle used to be the only thing "Delete" did, which is exactly the
// confusing part the admin UI has now split into two distinct controls: a
// toggle for active/inactive, and this for actually removing the row.
adminRoutes.delete('/products/:id', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');

  const product = await prisma.product.findUnique({ where: { id } });
  if (!product) {
    return c.json({ success: false, error: 'Product not found' }, 404);
  }

  // OrderItem.productId has no onDelete cascade, on purpose — an order a
  // customer paid for must never lose its line items just because the
  // product was later removed from the catalog. That means a hard delete
  // here would fail at the database level for any product with real order
  // history; checked up front for a clear message instead of a raw
  // FK-violation 500. Deactivating (the toggle above) is the right move for
  // these — it hides the product from the storefront without touching the
  // order record.
  const orderItemCount = await prisma.orderItem.count({ where: { productId: id } });
  if (orderItemCount > 0) {
    return c.json({
      success: false,
      error: `Cannot delete "${product.name}" — it appears in ${orderItemCount} order item(s). Deactivate it instead to keep order history intact.`,
    }, 400);
  }

  try {
    await prisma.$transaction(async (tx) => {
      // CartItem.productId/variantId also have no onDelete cascade, but
      // unlike orders a customer's open cart isn't a historical record
      // worth preserving — safe to just clear it here. Images, variants,
      // and reviews all cascade automatically via the schema itself.
      await tx.cartItem.deleteMany({ where: { productId: id } });
      await tx.product.delete({ where: { id } });
    });
  } catch (err: any) {
    // Backstop against a real order or cart item landing on this product
    // between the check above and the delete itself.
    if (err?.code === 'P2003') {
      return c.json({
        success: false,
        error: `Cannot delete "${product.name}" — it's still referenced elsewhere. Deactivate it instead.`,
      }, 400);
    }
    throw err;
  }

  await createAuditLog({
    userId: user.id,
    action: 'PRODUCT_DELETED',
    entity: 'product',
    entityId: id,
    details: { name: product.name },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, message: 'Product deleted' });
});

adminRoutes.post('/products/:id/variants', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const body = await c.req.json();
  const data = createVariantSchema.parse(body);

  let variant;
  try {
    variant = await prisma.productVariant.create({
      data: { ...data, productId: id },
    });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      const target = err?.meta?.target;
      const field = Array.isArray(target) && target.includes('sku') ? 'SKU' : 'size/color combination';
      return c.json({ success: false, error: `A variant with this ${field} already exists` }, 400);
    }
    throw err;
  }

  await createAuditLog({
    userId: user.id,
    action: 'VARIANT_CREATED',
    entity: 'product_variant',
    entityId: variant.id,
    details: { productId: id, sku: variant.sku, size: variant.size, color: variant.color, stock: variant.stock },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: variant }, 201);
});

adminRoutes.on(['PUT', 'PATCH'], '/products/:id/variants/:variantId', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const variantId = c.req.param('variantId');
  const body = await c.req.json();
  const { expectedStock, ...data } = updateVariantSchema.parse(body);

  const existing = await prisma.productVariant.findFirst({ where: { id: variantId, productId: id } });
  if (!existing) {
    return c.json({ success: false, error: 'Variant not found' }, 404);
  }

  let variant;
  try {
    const updated = await prisma.productVariant.updateMany({
      where: { id: variantId, ...(data.stock !== undefined ? { stock: expectedStock } : {}) },
      data,
    });
    if (!updated.count) {
      return c.json({ success: false, error: 'Stock changed while you were editing. Refresh and try again.' }, 409);
    }
    variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
  } catch (err: any) {
    if (err?.code === 'P2002') {
      const target = err?.meta?.target;
      const field = Array.isArray(target) && target.includes('sku') ? 'SKU' : 'size/color combination';
      return c.json({ success: false, error: `A variant with this ${field} already exists` }, 400);
    }
    throw err;
  }

  await createAuditLog({
    userId: user.id,
    action: 'VARIANT_UPDATED',
    entity: 'product_variant',
    entityId: variant.id,
    details: { productId: id, changes: data },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: variant });
});

adminRoutes.delete('/products/:id/variants/:variantId', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const variantId = c.req.param('variantId');

  const existing = await prisma.productVariant.findFirst({ where: { id: variantId, productId: id } });
  if (!existing) {
    return c.json({ success: false, error: 'Variant not found' }, 404);
  }

  try {
    await prisma.productVariant.delete({ where: { id: variantId } });
  } catch (err: any) {
    if (err?.code === 'P2003') {
      return c.json({
        success: false,
        error: 'This variant has existing orders and cannot be deleted. Set its stock to 0 instead.',
      }, 400);
    }
    throw err;
  }

  await createAuditLog({
    userId: user.id,
    action: 'VARIANT_DELETED',
    entity: 'product_variant',
    entityId: variantId,
    details: { productId: id, sku: existing.sku, size: existing.size, color: existing.color },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, message: 'Variant deleted' });
});

// Self-hosted upload: the file is written to UPLOAD_DIR (a persistent Docker
// volume in prod, see docker-compose.prod.yml) and served back from
// GET /uploads/:filename (app.ts) — no third-party image host required.
adminRoutes.post('/products/:id/images/upload', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');

  const body = await c.req.parseBody();
  const file = body['file'];
  const alt = typeof body['alt'] === 'string' ? body['alt'].trim() : '';

  if (!(file instanceof File)) {
    return c.json({ success: false, error: 'No file uploaded' }, 400);
  }
  if (!ALLOWED_IMAGE_TYPES[file.type]) {
    return c.json({ success: false, error: 'Only JPEG, PNG, WebP, or GIF images are allowed' }, 400);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return c.json({ success: false, error: 'Image must be under 8MB' }, 400);
  }
  if (alt.length < 2) {
    return c.json({ success: false, error: "Alt text is required (used for accessibility and SEO)" }, 400);
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());

  // The check above only looked at the Content-Type the uploader's browser
  // sent, which is just a client-supplied string. This looks at the file's
  // actual leading bytes and uses THAT to decide the extension, so a file
  // mislabeled (accidentally or deliberately) as an image can't get written
  // to disk and served back from our own domain.
  const detectedType = detectImageMimeType(rawBuffer);
  const ext = detectedType ? ALLOWED_IMAGE_TYPES[detectedType] : undefined;
  if (!ext) {
    return c.json({ success: false, error: 'File content is not a valid JPEG, PNG, WebP, or GIF image' }, 400);
  }

  const buffer = await stripImageMetadata(rawBuffer, detectedType!);

  await ensureUploadDir();
  const filename = `${randomUUID()}.${ext}`;
  const filePath = path.join(UPLOAD_DIR, filename);

  // The quota check and the write both need to happen atomically with
  // respect to other concurrent uploads — otherwise two requests can each
  // read a usage total that's still under the cap and both write, pushing
  // total usage past it. A Postgres advisory lock (same pattern as the
  // refund/order-cancel race fixes) serializes this globally, which is fine
  // for an admin-only, low-throughput endpoint writing at most 8MB at a time.
  let image;
  try {
    image = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('upload-quota'))`;

      const currentUsage = await getUploadDirSize();
      if (currentUsage + buffer.length > MAX_TOTAL_UPLOAD_BYTES) {
        throw new UploadQuotaError();
      }

      await fs.writeFile(filePath, buffer);

      try {
        const order = await tx.productImage.count({ where: { productId: id } });
        return await tx.productImage.create({
          data: { url: `${UPLOADS_URL_PREFIX}${filename}`, alt, order, productId: id },
        });
      } catch (err) {
        // The file already landed on disk before the DB insert failed (e.g.
        // productId doesn't exist — a foreign key violation) — without this
        // cleanup it becomes an orphan: not listed anywhere, but still
        // counted against the storage cap forever.
        await fs.unlink(filePath).catch(() => {});
        throw err;
      }
    }, { timeout: 10000 });
  } catch (err) {
    if (err instanceof UploadQuotaError) {
      return c.json({
        success: false,
        error: 'Upload storage limit reached. Delete some unused images before uploading more.',
      }, 507);
    }
    if ((err as { code?: string })?.code === 'P2003') {
      return c.json({ success: false, error: 'Product not found' }, 404);
    }
    throw err;
  }

  await createAuditLog({
    userId: user.id,
    action: 'IMAGE_UPLOADED',
    entity: 'product_image',
    entityId: image.id,
    details: { productId: id, filename },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: image }, 201);
});

adminRoutes.post('/products/:id/images', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const body = await c.req.json();
  const data = createImageSchema.parse(body);

  const order = data.order ?? (await prisma.productImage.count({ where: { productId: id } }));

  const image = await prisma.productImage.create({
    data: { ...data, order, productId: id },
  });

  await createAuditLog({
    userId: user.id,
    action: 'IMAGE_ADDED',
    entity: 'product_image',
    entityId: image.id,
    details: { productId: id, url: image.url },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: image }, 201);
});

// Registered before the /:imageId route below so this static path always
// wins the match, regardless of router internals.
//
// Reordering used to be two independent PATCH requests (one per swapped
// image) fired with Promise.all. If one succeeded and the other failed —
// a dropped connection, an expired token mid-flight — the two images could
// end up sharing the same order value with nothing holding the vacated one,
// silently corrupting which image the storefront shows as the cover photo.
// Applying the whole reorder inside one transaction makes it atomic: either
// every image gets its new order, or none do.
adminRoutes.patch('/products/:id/images/reorder', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const body = await c.req.json();
  const order = (body as { order?: unknown }).order;

  if (
    !Array.isArray(order) ||
    order.length === 0 ||
    !order.every(
      (o): o is { id: string; order: number } =>
        typeof o === 'object' && o !== null && typeof o.id === 'string' && typeof o.order === 'number'
    )
  ) {
    return c.json({ success: false, error: 'order must be a non-empty array of { id, order }' }, 400);
  }

  const imageIds = order.map((o) => o.id);
  const existing = await prisma.productImage.findMany({
    where: { id: { in: imageIds }, productId: id },
    select: { id: true },
  });
  if (existing.length !== imageIds.length) {
    return c.json({ success: false, error: 'One or more images do not belong to this product' }, 400);
  }

  const images = await prisma.$transaction(
    order.map((o) => prisma.productImage.update({ where: { id: o.id }, data: { order: o.order } }))
  );

  await createAuditLog({
    userId: user.id,
    action: 'IMAGES_REORDERED',
    entity: 'product_image',
    entityId: id,
    details: { productId: id, order },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: images });
});

adminRoutes.on(['PUT', 'PATCH'], '/products/:id/images/:imageId', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const imageId = c.req.param('imageId');
  const body = await c.req.json();
  const data = updateImageSchema.parse(body);

  const existing = await prisma.productImage.findFirst({ where: { id: imageId, productId: id } });
  if (!existing) {
    return c.json({ success: false, error: 'Image not found' }, 404);
  }

  const image = await prisma.productImage.update({ where: { id: imageId }, data });

  await createAuditLog({
    userId: user.id,
    action: 'IMAGE_UPDATED',
    entity: 'product_image',
    entityId: image.id,
    details: { productId: id, changes: data },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: image });
});

adminRoutes.delete('/products/:id/images/:imageId', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const imageId = c.req.param('imageId');

  const existing = await prisma.productImage.findFirst({ where: { id: imageId, productId: id } });
  if (!existing) {
    return c.json({ success: false, error: 'Image not found' }, 404);
  }

  await prisma.productImage.delete({ where: { id: imageId } });

  // Only unlink files we actually wrote (self-hosted uploads) — leave
  // externally-pasted URLs alone since we don't own that file.
  if (existing.url.startsWith(UPLOADS_URL_PREFIX)) {
    const filename = existing.url.slice(UPLOADS_URL_PREFIX.length);
    await fs.unlink(path.join(UPLOAD_DIR, filename)).catch(() => {});
  }

  await createAuditLog({
    userId: user.id,
    action: 'IMAGE_DELETED',
    entity: 'product_image',
    entityId: imageId,
    details: { productId: id, url: existing.url },
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, message: 'Image deleted' });
});

// Audit logs
adminRoutes.get('/audit-logs', async (c) => {
  const { page, limit } = parsePagination(c.req.query(), 50);

  const logs = await prisma.auditLog.findMany({
    include: { user: { select: { name: true, email: true } } },
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * limit,
    take: limit,
  });

  return c.json({ success: true, data: logs });
});

// Security dashboard
adminRoutes.get('/security', async (c) => {
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [failedLogins, lockedAccounts, recentAuditLogs] = await Promise.all([
    prisma.user.count({ where: { failedLogins: { gt: 0 } } }),
    prisma.user.count({ where: { lockedUntil: { gt: new Date() } } }),
    prisma.auditLog.findMany({
      where: { createdAt: { gte: oneDayAgo } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { user: { select: { name: true, email: true } } },
    }),
  ]);

  return c.json({
    success: true,
    data: { failedLogins, lockedAccounts, recentAuditLogs },
  });
});

// Store settings — currently just tax rate, but the point of the
// StoreSetting table (see schema.prisma) is that more of these can move
// here later (shipping rates, free-shipping threshold, ...) without a
// schema migration each time: just a new key read/written the same way.
adminRoutes.get('/settings', async (c) => {
  const [taxRate, shippingPrices, freeShippingThreshold] = await Promise.all([
    getSetting('taxRate', TAX_RATE),
    getSetting('shippingPrices', DEFAULT_SHIPPING_PRICES),
    getSetting('freeShippingThreshold', FREE_SHIPPING_THRESHOLD),
  ]);
  return c.json({ success: true, data: { taxRate, shippingPrices, freeShippingThreshold } });
});

// Each admin Settings card saves independently (Tax Rate vs. Shipping), so
// this accepts any non-empty subset of the three keys and only touches the
// ones actually present — a Shipping save must never also silently rewrite
// taxRate to whatever the form happened to hold at the time.
adminRoutes.patch('/settings', async (c) => {
  const user = c.get('user');
  const body = await c.req.json();
  const data = updateSettingsSchema.parse(body);

  const updated: Record<string, unknown> = {};
  if (data.taxRate !== undefined) {
    await setSetting('taxRate', data.taxRate);
    updated.taxRate = data.taxRate;
  }
  if (data.shippingPrices !== undefined) {
    await setSetting('shippingPrices', data.shippingPrices);
    updated.shippingPrices = data.shippingPrices;
  }
  if (data.freeShippingThreshold !== undefined) {
    await setSetting('freeShippingThreshold', data.freeShippingThreshold);
    updated.freeShippingThreshold = data.freeShippingThreshold;
  }

  await createAuditLog({
    userId: user.id,
    action: 'SETTINGS_UPDATED',
    entity: 'settings',
    entityId: Object.keys(updated).join(','),
    details: updated,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || 'unknown',
  });

  return c.json({ success: true, data: updated });
});

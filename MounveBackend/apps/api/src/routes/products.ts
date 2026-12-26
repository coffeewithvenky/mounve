import { Hono } from 'hono';
import { prisma } from '@mounve/db';
import { productQuerySchema } from '@mounve/shared';

export const productRoutes = new Hono();

// Never expose exact inventory counts on public endpoints — competitors/bots
// could scrape stock levels across the catalog. Cart/checkout still validate
// against the real Prisma value server-side.
function sanitizeVariants<T extends { stock: number }>(variants: T[]) {
  return variants.map(({ stock, ...rest }) => ({ ...rest, inStock: stock > 0 }));
}

productRoutes.get('/', async (c) => {
  const query = productQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));

  const where: Record<string, unknown> = { isActive: true };

  if (query.category) {
    where.category = { slug: query.category };
  }
  if (query.size && query.color) {
    where.variants = {
      some: {
        AND: [
          { size: query.size, stock: { gt: 0 } },
          { color: { contains: query.color, mode: 'insensitive' } },
        ],
      },
    };
  } else if (query.size) {
    where.variants = { some: { size: query.size, stock: { gt: 0 } } };
  } else if (query.color) {
    where.variants = { some: { color: { contains: query.color, mode: 'insensitive' } } };
  }
  if (query.minPrice || query.maxPrice) {
    where.price = {};
    if (query.minPrice) (where.price as Record<string, number>).gte = query.minPrice;
    if (query.maxPrice) (where.price as Record<string, number>).lte = query.maxPrice;
  }
  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const orderBy: Record<string, string> = {};
  switch (query.sort) {
    case 'price_asc': orderBy.price = 'asc'; break;
    case 'price_desc': orderBy.price = 'desc'; break;
    case 'popular': orderBy.totalSold = 'desc'; break;
    default: orderBy.createdAt = 'desc';
  }

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: {
        images: { orderBy: { order: 'asc' }, take: 1 },
        variants: { select: { id: true, size: true, color: true, colorHex: true, price: true, stock: true } },
        category: { select: { id: true, name: true, slug: true } },
      },
    }),
    prisma.product.count({ where }),
  ]);

  return c.json({
    success: true,
    data: products.map((p: any) => ({ ...p, variants: sanitizeVariants(p.variants) })),
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.ceil(total / query.limit),
    hasMore: query.page * query.limit < total,
  });
});

productRoutes.get('/featured', async (c) => {
  const products = await prisma.product.findMany({
    where: { isActive: true, isFeatured: true },
    include: {
      // All photos, not just the cover: the homepage shows some products in
      // their off-white colourway and picks that photo by its alt text.
      images: { orderBy: { order: 'asc' } },
      variants: { select: { id: true, size: true, color: true, colorHex: true, price: true, stock: true } },
      category: { select: { id: true, name: true, slug: true } },
    },
    // Oldest first: the featured list is the curated collection in launch
    // order, not a "newest drops" feed.
    orderBy: { createdAt: 'asc' },
    take: 8,
  });

  return c.json({
    success: true,
    data: products.map((p: any) => ({ ...p, variants: sanitizeVariants(p.variants) })),
  });
});

productRoutes.get('/categories', async (c) => {
  const categories = await prisma.category.findMany({
    where: { isActive: true },
    orderBy: { order: 'asc' },
    // Filtered to isActive products only — this is the public endpoint, and
    // an unfiltered count includes deactivated/retired products customers
    // can't see or buy, inflating the "N Styles" shown on the storefront's
    // category tiles above the real number of things actually for sale.
    // (apps/api/src/routes/admin.ts's GET /admin/categories intentionally
    // counts every product regardless of isActive — that one is for admins
    // deciding whether a category is safe to delete.)
    include: { _count: { select: { products: { where: { isActive: true } } } } },
  });

  return c.json({ success: true, data: categories });
});

productRoutes.get('/:slug', async (c) => {
  const slug = c.req.param('slug');

  const product = await prisma.product.findUnique({
    where: { slug },
    include: {
      images: { orderBy: { order: 'asc' } },
      // Stable order (oldest first) so the product page's default colour is
      // always the one the product launched with, not whichever colour the
      // database happens to return first.
      variants: { orderBy: { createdAt: 'asc' } },
      category: true,
    },
  });

  if (!product || !product.isActive) {
    return c.json({ success: false, error: 'Product not found' }, 404);
  }

  // Get related products
  const related = await prisma.product.findMany({
    where: {
      categoryId: product.categoryId,
      id: { not: product.id },
      isActive: true,
    },
    include: {
      images: { orderBy: { order: 'asc' }, take: 1 },
      variants: { select: { id: true, size: true, color: true, colorHex: true, price: true, stock: true } },
    },
    take: 4,
  });

  return c.json({
    success: true,
    data: {
      ...product,
      variants: sanitizeVariants(product.variants),
      relatedProducts: related.map((p: any) => ({ ...p, variants: sanitizeVariants(p.variants) })),
    },
  });
});

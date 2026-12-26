import { Hono } from 'hono';
import { prisma } from '@mounve/db';
import { addToCartSchema, updateCartItemSchema, MAX_CART_ITEMS, MAX_QUANTITY_PER_ITEM } from '@mounve/shared';
import { requireCart } from '../middleware/storefront';
import { cartView, heldUnits } from '../lib/cart';
import { hashToken, newCartToken } from '../lib/tokens';

export const storeCartRoutes = new Hono();

// Never says how many are left: exact stock is not public.
const NOT_ENOUGH = { success: false, code: 'OUT_OF_STOCK', error: "We don't have that many in stock." };

storeCartRoutes.post('/', async (c) => {
  const token = newCartToken();
  const cart = await prisma.cart.create({ data: { tokenHash: hashToken(token) } });
  return c.json({ success: true, token, data: await cartView(cart.id) }, 201);
});

storeCartRoutes.use('*', requireCart());

storeCartRoutes.get('/', async (c) => c.json({ success: true, data: await cartView(c.get('cartId')) }));

storeCartRoutes.post('/items', async (c) => {
  const cartId = c.get('cartId');
  const { variantId, quantity } = addToCartSchema.parse(await c.req.json());

  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId },
    include: { product: { select: { isActive: true } } },
  });
  if (!variant?.product.isActive) {
    return c.json({ success: false, code: 'UNAVAILABLE', error: 'This item is no longer available.' }, 404);
  }

  // Locking the bag makes two quick clicks add up instead of colliding.
  const problem = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Cart" WHERE id = ${cartId} FOR UPDATE`;
    const existing = await tx.cartItem.findUnique({ where: { cartId_variantId: { cartId, variantId } } });
    if (!existing && (await tx.cartItem.count({ where: { cartId } })) >= MAX_CART_ITEMS) {
      return { success: false, code: 'BAG_FULL', error: 'Your bag is full.' };
    }
    const total = (existing?.quantity ?? 0) + quantity;
    if (total > MAX_QUANTITY_PER_ITEM) {
      return { success: false, code: 'QUANTITY_LIMIT', error: `You can buy up to ${MAX_QUANTITY_PER_ITEM} of each item.` };
    }
    if (total > variant.stock + ((await heldUnits(tx, cartId)).get(variantId) ?? 0)) return NOT_ENOUGH;
    await tx.cartItem.upsert({
      where: { cartId_variantId: { cartId, variantId } },
      create: { cartId, variantId, productId: variant.productId, quantity },
      update: { quantity: total },
    });
    await tx.cart.update({ where: { id: cartId }, data: { updatedAt: new Date() } });
    return null;
  });
  if (problem) return c.json(problem, 409);

  return c.json({ success: true, data: await cartView(cartId) });
});

storeCartRoutes.patch('/items/:itemId', async (c) => {
  const cartId = c.get('cartId');
  const { quantity } = updateCartItemSchema.parse(await c.req.json());

  const item = await prisma.cartItem.findFirst({
    where: { id: c.req.param('itemId'), cartId },
    include: { variant: { select: { stock: true } } },
  });
  if (!item) return c.json({ success: false, code: 'ITEM_NOT_FOUND', error: 'That item is no longer in your bag.' }, 404);
  // Reducing is always allowed, even if stock has since dropped below the new quantity.
  if (quantity > item.quantity) {
    const held = (await heldUnits(prisma, cartId)).get(item.variantId) ?? 0;
    if (quantity > item.variant.stock + held) return c.json(NOT_ENOUGH, 409);
  }

  if (quantity === 0) await prisma.cartItem.deleteMany({ where: { id: item.id } });
  else await prisma.cartItem.updateMany({ where: { id: item.id }, data: { quantity } });
  await prisma.cart.update({ where: { id: cartId }, data: { updatedAt: new Date() } });

  return c.json({ success: true, data: await cartView(cartId) });
});

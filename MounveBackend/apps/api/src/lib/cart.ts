import { prisma, type Prisma } from '@mounve/db';
import { toPaise } from '@mounve/shared';

export interface PricedLine {
  id: string;
  productId: string;
  variantId: string;
  productSlug: string;
  productName: string;
  productImage: string;
  size: string;
  color: string;
  quantity: number;
  /** Paise. */
  unitPrice: number;
  /** Paise. */
  lineTotal: number;
  isActive: boolean;
  /** Still on sale, with enough stock for this quantity. */
  available: boolean;
}

/** Units this bag already holds through its own unpaid order. They are still the shopper's to buy. */
export async function heldUnits(db: Prisma.TransactionClient, cartId: string): Promise<Map<string, number>> {
  const items = await db.orderItem.findMany({ where: { order: { cartId, status: 'PENDING' } } });
  return new Map(items.map((item) => [item.variantId, item.quantity]));
}

/** Bag lines at current prices. The product always comes from the variant, never from the request. */
export async function loadCartLines(db: Prisma.TransactionClient, cartId: string): Promise<PricedLine[]> {
  const items = await db.cartItem.findMany({
    where: { cartId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { variant: { include: { product: { include: { images: { take: 1, orderBy: { order: 'asc' } } } } } } },
  });
  const held = await heldUnits(db, cartId);
  return items.map(({ id, quantity, variant }) => {
    const { product } = variant;
    const unitPrice = toPaise(variant.price ?? product.price);
    return {
      id,
      productId: product.id,
      variantId: variant.id,
      productSlug: product.slug,
      productName: product.name,
      productImage: product.images[0]?.url ?? '',
      size: variant.size,
      color: variant.color,
      quantity,
      unitPrice,
      lineTotal: unitPrice * quantity,
      isActive: product.isActive,
      available: product.isActive && variant.stock + (held.get(variant.id) ?? 0) >= quantity,
    };
  });
}

export const subtotalOf = (lines: PricedLine[]): number => lines.reduce((sum, line) => sum + line.lineTotal, 0);

export async function cartView(cartId: string) {
  const lines = await loadCartLines(prisma, cartId);
  return {
    lines: lines.map(({ productId: _productId, productImage: _productImage, isActive: _isActive, ...line }) => line),
    subtotal: subtotalOf(lines),
  };
}

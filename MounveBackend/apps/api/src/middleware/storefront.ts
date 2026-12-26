import type { MiddlewareHandler } from 'hono';
import { prisma } from '@mounve/db';
import { isStorefront } from '../lib/request-ip';
import { hashToken } from '../lib/tokens';

declare module 'hono' {
  interface ContextVariableMap {
    cartId: string;
  }
}

/** Only the storefront server may call /api/store/*. */
export function requireStorefront(): MiddlewareHandler {
  return async (c, next) => {
    if (!isStorefront(c)) return c.json({ success: false, error: 'Unauthorized' }, 401);
    await next();
  };
}

/** Resolves the bag from the token in the shopper's cookie. */
export function requireCart(): MiddlewareHandler {
  return async (c, next) => {
    const token = c.req.header('x-cart-token');
    const cart = token
      ? await prisma.cart.findUnique({ where: { tokenHash: hashToken(token) }, select: { id: true } })
      : null;
    if (!cart) return c.json({ success: false, code: 'CART_NOT_FOUND', error: 'Your bag has expired.' }, 404);
    c.set('cartId', cart.id);
    await next();
  };
}

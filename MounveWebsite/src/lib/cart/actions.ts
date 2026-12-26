"use server";

import { cookies } from "next/headers";
import { basePath } from "@/lib/base-path";
import { commerce, CommerceError, type Bag, type Cart } from "@/lib/commerce";
import { CART_COOKIE as COOKIE } from "./cookie";

export type CartResult = { ok: true; cart: Bag } | { ok: false; cart: Bag | null; error: string };

function forBrowser(cart: Cart): Bag;
function forBrowser(cart: Cart | null): Bag | null;
function forBrowser(cart: Cart | null): Bag | null {
  if (!cart) return null;
  const { lines, totalQuantity, subtotal, checkoutUrl } = cart;
  return { lines, totalQuantity, subtotal, checkoutUrl };
}

async function persist(cart: Cart) {
  (await cookies()).set(COOKIE, cart.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: basePath || "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return cart;
}

async function currentCart(): Promise<Cart | null> {
  const id = (await cookies()).get(COOKIE)?.value;
  return id ? commerce.getCart(id) : null;
}

async function ensureCart(): Promise<Cart> {
  return (await currentCart()) ?? persist(await commerce.createCart());
}

function failure(err: unknown, cart: Cart | null): CartResult {
  const error = err instanceof CommerceError ? err.userMessage : "Something went wrong. Please try again.";
  if (!(err instanceof CommerceError)) console.error(err);
  return { ok: false, cart: forBrowser(cart), error };
}

function validQuantity(q: number, min: number) {
  return Number.isInteger(q) && q >= min && q <= 99;
}

export async function getCart(): Promise<Bag | null> {
  return forBrowser(await currentCart());
}

export async function addToCart(variantId: string, quantity: number): Promise<CartResult> {
  if (typeof variantId !== "string" || !validQuantity(quantity, 1)) {
    return { ok: false, cart: null, error: "Please choose a valid size and quantity." };
  }
  let cart: Cart | null = null;
  try {
    cart = await ensureCart();
    return { ok: true, cart: forBrowser(await persist(await commerce.addToCart(cart.id, [{ variantId, quantity }]))) };
  } catch (err) {
    return failure(err, cart);
  }
}

export async function updateLine(lineId: string, quantity: number): Promise<CartResult> {
  let cart: Cart | null = null;
  try {
    cart = await currentCart();
    if (!cart) return { ok: false, cart: null, error: "Your bag has expired. Please add the item again." };
    if (!validQuantity(quantity, 0)) return { ok: false, cart: forBrowser(cart), error: "Please choose a valid quantity." };
    const next =
      quantity === 0 ? await commerce.removeCartLine(cart.id, lineId) : await commerce.updateCartLine(cart.id, lineId, quantity);
    return { ok: true, cart: forBrowser(await persist(next)) };
  } catch (err) {
    return failure(err, cart);
  }
}

export async function removeLine(lineId: string): Promise<CartResult> {
  return updateLine(lineId, 0);
}

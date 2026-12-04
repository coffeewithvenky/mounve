"use server";

import { cookies } from "next/headers";
import { commerce, CommerceError, type Cart } from "@/lib/commerce";

const COOKIE = "mounve_cart";

export type CartResult = { ok: true; cart: Cart } | { ok: false; cart: Cart | null; error: string };

async function persist(cart: Cart) {
  (await cookies()).set(COOKIE, cart.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return cart;
}

async function currentCart(): Promise<Cart | null> {
  const id = (await cookies()).get(COOKIE)?.value;
  if (!id) return null;
  try {
    return await commerce.getCart(id);
  } catch {
    return null;
  }
}

async function ensureCart(): Promise<Cart> {
  return (await currentCart()) ?? persist(await commerce.createCart());
}

function failure(err: unknown, cart: Cart | null): CartResult {
  const error = err instanceof CommerceError ? err.userMessage : "Something went wrong. Please try again.";
  if (!(err instanceof CommerceError)) console.error(err);
  return { ok: false, cart, error };
}

function validQuantity(q: number, min: number) {
  return Number.isInteger(q) && q >= min && q <= 99;
}

export async function getCart(): Promise<Cart | null> {
  return currentCart();
}

export async function addToCart(variantId: string, quantity: number): Promise<CartResult> {
  if (typeof variantId !== "string" || !validQuantity(quantity, 1)) {
    return { ok: false, cart: null, error: "Please choose a valid size and quantity." };
  }
  let cart: Cart | null = null;
  try {
    cart = await ensureCart();
    return { ok: true, cart: await persist(await commerce.addToCart(cart.id, [{ variantId, quantity }])) };
  } catch (err) {
    return failure(err, cart);
  }
}

export async function updateLine(lineId: string, quantity: number): Promise<CartResult> {
  const cart = await currentCart();
  if (!cart) return { ok: false, cart: null, error: "Your bag has expired. Please add the item again." };
  if (!validQuantity(quantity, 0)) return { ok: false, cart, error: "Please choose a valid quantity." };
  try {
    const next =
      quantity === 0 ? await commerce.removeCartLine(cart.id, lineId) : await commerce.updateCartLine(cart.id, lineId, quantity);
    return { ok: true, cart: await persist(next) };
  } catch (err) {
    return failure(err, cart);
  }
}

export async function removeLine(lineId: string): Promise<CartResult> {
  return updateLine(lineId, 0);
}

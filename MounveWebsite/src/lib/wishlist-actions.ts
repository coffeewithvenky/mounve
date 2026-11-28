"use server";

import { commerce } from "@/lib/commerce";
import { toCardData, type ProductCardData } from "@/lib/product-card";

/** Resolves saved handles to card data; silently drops products that no longer exist. */
export async function getWishlistProducts(handles: string[]): Promise<ProductCardData[]> {
  const safe = handles.filter((h) => typeof h === "string" && /^[a-z0-9-]{1,100}$/.test(h)).slice(0, 50);
  const products = await Promise.all(safe.map((h) => commerce.getProduct(h).catch(() => null)));
  return products.filter((p) => p !== null).map(toCardData);
}

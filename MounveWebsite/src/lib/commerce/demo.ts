import "server-only";
import { fromMinor, toMinor } from "@/lib/money";
import { DEMO_COLLECTIONS, DEMO_CURRENCY, DEMO_PRODUCTS } from "./demo-data";
import { CommerceError, type Cart, type CartLine, type CommerceProvider, type Product } from "./types";

/**
 * Demo provider. The cart lives entirely in its id: a base64url-encoded list of
 * {variantId, quantity}. Prices and stock are ALWAYS re-derived from the
 * catalogue on the server, so a tampered cookie cannot change prices.
 * Checkout is deliberately unavailable (checkoutUrl: null).
 */

type StoredLine = { v: string; q: number };
const MAX_LINES = 30;
const MAX_QTY_PER_LINE = 10;

function encode(lines: StoredLine[]): string {
  return "demo." + Buffer.from(JSON.stringify(lines)).toString("base64url");
}

export function decodeDemoCart(id: string): StoredLine[] {
  if (!id.startsWith("demo.")) return [];
  try {
    const parsed: unknown = JSON.parse(Buffer.from(id.slice(5), "base64url").toString("utf8"));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (l): l is StoredLine =>
          typeof l === "object" && l !== null && typeof l.v === "string" && Number.isInteger(l.q) && l.q > 0,
      )
      .slice(0, MAX_LINES);
  } catch {
    return [];
  }
}

function findVariant(variantId: string) {
  for (const product of DEMO_PRODUCTS) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (variant) return { product, variant };
  }
  return null;
}

function hydrate(stored: StoredLine[]): Cart {
  const lines: CartLine[] = [];
  let subtotalMinor = 0;
  for (const s of stored) {
    const found = findVariant(s.v);
    if (!found) continue; // product removed from catalogue: drop the line
    const { product, variant } = found;
    const cap = Math.min(MAX_QTY_PER_LINE, variant.quantityAvailable ?? MAX_QTY_PER_LINE);
    const quantity = Math.min(s.q, cap);
    if (!variant.availableForSale || quantity < 1) continue;
    const lineMinor = toMinor(variant.price.amount) * quantity;
    subtotalMinor += lineMinor;
    lines.push({
      id: variant.id,
      quantity,
      available: true,
      merchandise: {
        variantId: variant.id,
        variantTitle: variant.title,
        selectedOptions: variant.selectedOptions,
        productHandle: product.handle,
        productTitle: product.title,
        image: variant.image,
        price: variant.price,
        quantityAvailable: variant.quantityAvailable,
      },
      cost: fromMinor(lineMinor, variant.price.currencyCode),
    });
  }
  const stripped = lines.map((l) => ({ v: l.merchandise.variantId, q: l.quantity }));
  return {
    id: encode(stripped),
    lines,
    totalQuantity: lines.reduce((n, l) => n + l.quantity, 0),
    subtotal: fromMinor(subtotalMinor, DEMO_CURRENCY),
    checkoutUrl: null,
  };
}

function matchesQuery(p: Product, q: string) {
  const needle = q.toLowerCase();
  return (
    p.title.toLowerCase().includes(needle) ||
    p.tags.some((t) => t.includes(needle)) ||
    p.options.some((o) => o.values.some((v) => v.name.toLowerCase().includes(needle)))
  );
}

export const demoProvider: CommerceProvider = {
  mode: "demo",

  async getProducts({ collection, query, limit } = {}) {
    let list = [...DEMO_PRODUCTS];
    if (collection && collection !== "all") list = list.filter((p) => p.tags.includes(collection));
    if (collection === "new-in") list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (query) list = list.filter((p) => matchesQuery(p, query));
    return limit ? list.slice(0, limit) : list;
  },

  async getProduct(handle) {
    return DEMO_PRODUCTS.find((p) => p.handle === handle) ?? null;
  },

  async getCollection(handle) {
    return DEMO_COLLECTIONS.find((c) => c.handle === handle) ?? null;
  },

  async getCollections() {
    return DEMO_COLLECTIONS;
  },

  async getRelatedProducts(product, limit = 4) {
    const scored = DEMO_PRODUCTS.filter((p) => p.handle !== product.handle)
      .map((p) => ({ p, score: p.tags.filter((t) => product.tags.includes(t)).length }))
      .sort((a, b) => b.score - a.score);
    return scored.slice(0, limit).map((s) => s.p);
  },

  async getCart(cartId) {
    return hydrate(decodeDemoCart(cartId));
  },

  async createCart() {
    return hydrate([]);
  },

  async addToCart(cartId, add) {
    const lines = decodeDemoCart(cartId);
    for (const { variantId, quantity } of add) {
      const found = findVariant(variantId);
      if (!found) throw new CommerceError(`Unknown variant ${variantId}`, "This item is no longer available.");
      if (!found.variant.availableForSale) {
        throw new CommerceError(`Variant sold out ${variantId}`, "Sorry, that size and colour is sold out.");
      }
      const existing = lines.find((l) => l.v === variantId);
      const already = existing?.q ?? 0;
      const cap = Math.min(MAX_QTY_PER_LINE, found.variant.quantityAvailable ?? MAX_QTY_PER_LINE);
      if (already + quantity > cap) {
        throw new CommerceError(
          `Quantity exceeds availability for ${variantId}`,
          cap - already > 0 ? `Only ${cap - already} more available.` : "You already have all available stock in your bag.",
        );
      }
      if (existing) existing.q += quantity;
      else lines.push({ v: variantId, q: quantity });
    }
    if (lines.length > MAX_LINES) throw new CommerceError("Too many lines", "Your bag is full.");
    return hydrate(lines);
  },

  async updateCartLine(cartId, lineId, quantity) {
    const lines = decodeDemoCart(cartId);
    const line = lines.find((l) => l.v === lineId);
    if (!line) throw new CommerceError("Line not found", "That item is no longer in your bag.");
    const found = findVariant(lineId);
    const cap = Math.min(MAX_QTY_PER_LINE, found?.variant.quantityAvailable ?? MAX_QTY_PER_LINE);
    if (quantity > cap) throw new CommerceError("Quantity exceeds availability", `Only ${cap} available.`);
    line.q = quantity;
    return hydrate(lines.filter((l) => l.q > 0));
  },

  async removeCartLine(cartId, lineId) {
    return hydrate(decodeDemoCart(cartId).filter((l) => l.v !== lineId));
  },
};

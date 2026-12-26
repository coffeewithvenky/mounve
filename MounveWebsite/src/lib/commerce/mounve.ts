import "server-only";
import { hasPhoto, photo, type PhotoSlot } from "@/content/images";
import { fromMinor } from "@/lib/money";
import { StoreApiError, storeApi } from "@/lib/store-api";
import { CommerceError, type Cart, type CommerceProvider, type Product, type ProductOption } from "./types";

type BackendProduct = {
  slug: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  updatedAt: string;
  variants: {
    id: string;
    size: string;
    color: string;
    colorHex: string;
    inStock: boolean;
    price?: number | null;
  }[];
};

/** Bag lines from the API. Amounts are paise. */
type BackendBag = {
  lines: {
    id: string;
    variantId: string;
    productSlug: string;
    size: string;
    color: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    available: boolean;
  }[];
  subtotal: number;
};

const SIZE_ORDER = ["xs", "s", "m", "l", "xl", "2xl", "3xl"];
const collection = { handle: "all", title: "Shop all", description: "MOVE, the Mounve fitted tee." };
const photosByColour = new Map<string, PhotoSlot>([
  ["black", "product-black"],
  ["white", "product-white"],
  ["brown", "product-brown"],
  ["rose pink", "product-rose"],
  ["beige", "product-beige"],
]);

const money = (price: number) => fromMinor(Math.round(price * 100), "INR");

/** Real product photos only: a placeholder must never pass for the item on sale. Development shows them. */
function photoFor(colour: string) {
  const slot = photosByColour.get(colour.toLowerCase());
  const asset = slot && (hasPhoto(slot) || process.env.NODE_ENV === "development") ? photo(slot) : null;
  return asset && { url: asset.src, alt: asset.alt, width: asset.width, height: asset.height };
}

/** The API returns options in no useful order. Unknown names go last. */
function inOrder(values: Map<string, ProductOption["values"][number]>, order: string[]) {
  const rank = (name: string) => {
    const index = order.indexOf(name.toLowerCase());
    return index === -1 ? order.length : index;
  };
  return [...values.values()].sort((a, b) => rank(a.name) - rank(b.name));
}

export function createMounveProvider(origin: string, vNeckSlug: string, roundNeckSlug: string): CommerceProvider {
  const base = new URL(origin);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("MOUNVE_API_ORIGIN must be an HTTP(S) origin without credentials or a path.");
  }
  const slugs = [vNeckSlug, roundNeckSlug];
  if (new Set(slugs).size !== 2 || slugs.some((slug) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) {
    throw new Error("Configure two distinct product slugs for MOVE.");
  }

  async function fetchStyle(slug: string): Promise<BackendProduct | null> {
    const response = await fetch(new URL(`/api/products/${slug}`, base), {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 60 },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new CommerceError(`Mounve catalogue returned HTTP ${response.status}`);
    const payload = await response.json() as { success?: boolean; data?: BackendProduct };
    if (!payload.success || payload.data?.slug !== slug || !Array.isArray(payload.data.variants)) {
      throw new CommerceError("Unexpected Mounve catalogue response");
    }
    return payload.data;
  }

  async function loadMove(): Promise<Product | null> {
    const [vNeck, roundNeck] = await Promise.all(slugs.map(fetchStyle));
    const styles = [[vNeck, "V-Neck"], [roundNeck, "Round Neck"]] as const;
    const variants: Product["variants"] = [];
    const images: Product["images"] = [];
    const options = {
      neck: new Map<string, ProductOption["values"][number]>(),
      colour: new Map<string, ProductOption["values"][number]>(),
      size: new Map<string, ProductOption["values"][number]>(),
    };
    for (const [style, neck] of styles) {
      if (!style) continue;
      for (const variant of style.variants) {
        const colour = variant.color;
        const size = variant.size;
        const image = photoFor(colour);
        if (image && !options.colour.has(colour)) images.push({ ...image, colour });
        options.neck.set(neck, { name: neck });
        options.colour.set(colour, { name: colour, swatch: variant.colorHex });
        options.size.set(size, { name: size });
        const price = variant.price ?? style.price;
        variants.push({
          id: variant.id,
          title: `${neck} / ${colour} / ${size}`,
          availableForSale: variant.inStock,
          quantityAvailable: null,
          selectedOptions: [
            { name: "Neck type", value: neck },
            { name: "Colour", value: colour },
            { name: "Size", value: size },
          ],
          price: money(price),
          compareAtPrice: style.compareAtPrice != null && style.compareAtPrice > price
            ? money(style.compareAtPrice)
            : null,
          image,
        });
      }
    }

    const primary = vNeck ?? roundNeck;
    if (!primary || variants.length === 0) return null;
    const prices = variants.map(({ price }) => Number(price.amount));
    return {
      id: "move",
      title: "MOVE",
      handle: "move",
      description: primary.description,
      options: [
        { name: "Neck type", values: [...options.neck.values()] },
        { name: "Colour", values: inOrder(options.colour, [...photosByColour.keys()]) },
        { name: "Size", values: inOrder(options.size, SIZE_ORDER) },
      ],
      variants,
      images,
      priceRange: { min: money(Math.min(...prices)), max: money(Math.max(...prices)) },
      availableForSale: variants.some(({ availableForSale }) => availableForSale),
      details: { fabric: null, care: null, fit: null },
      tags: ["move"],
      updatedAt: [vNeck?.updatedAt, roundNeck?.updatedAt].filter(Boolean).sort().at(-1) ?? primary.updatedAt,
    };
  }

  /** The bag's id is its secret token, which lives only in the shopper's httpOnly cookie. */
  function toCart(token: string, { lines, subtotal }: BackendBag): Cart {
    return {
      id: token,
      lines: lines.map((line) => {
        const neck = line.productSlug === vNeckSlug ? "V-Neck" : "Round Neck";
        return {
          id: line.id,
          quantity: line.quantity,
          available: line.available,
          merchandise: {
            variantId: line.variantId,
            variantTitle: `${neck} / ${line.color} / ${line.size}`,
            selectedOptions: [
              { name: "Neck type", value: neck },
              { name: "Colour", value: line.color },
              { name: "Size", value: line.size },
            ],
            productHandle: "move",
            productTitle: "MOVE",
            image: photoFor(line.color),
            price: fromMinor(line.unitPrice, "INR"),
            quantityAvailable: null,
          },
          cost: fromMinor(line.lineTotal, "INR"),
        };
      }),
      totalQuantity: lines.reduce((sum, line) => sum + line.quantity, 0),
      subtotal: fromMinor(subtotal, "INR"),
      checkoutUrl: "/checkout",
    };
  }

  async function changeLine(cartToken: string, lineId: string, quantity: number): Promise<Cart> {
    const { data } = await storeApi<{ data: BackendBag }>(`/cart/items/${encodeURIComponent(lineId)}`, {
      method: "PATCH",
      cartToken,
      body: { quantity },
    });
    return toCart(cartToken, data);
  }

  return {
    mode: "mounve",
    async getProducts({ collection: handle, query, limit } = {}) {
      if ((handle && handle !== collection.handle) || limit === 0) return [];
      const product = await loadMove();
      if (!product) return [];
      const searchable = [product.title, product.description, ...product.options.flatMap(({ values }) => values.map(({ name }) => name))];
      if (query && !searchable.some((value) => value.toLowerCase().includes(query.trim().toLowerCase()))) return [];
      return [product];
    },
    getProduct: (handle) => handle === "move" ? loadMove() : Promise.resolve(null),
    async getCollection(handle) {
      return handle === collection.handle ? collection : null;
    },
    async getCollections() {
      return [collection];
    },
    async getRelatedProducts() {
      return [];
    },
    async getCart(cartToken) {
      try {
        return toCart(cartToken, (await storeApi<{ data: BackendBag }>("/cart", { cartToken })).data);
      } catch (err) {
        // Only an unknown bag counts as "no bag". If the API is down, the shopper keeps theirs.
        if (err instanceof StoreApiError && err.code === "CART_NOT_FOUND") return null;
        throw err;
      }
    },
    async createCart() {
      const { token, data } = await storeApi<{ token: string; data: BackendBag }>("/cart", { method: "POST" });
      return toCart(token, data);
    },
    async addToCart(cartToken, lines) {
      let bag: BackendBag | undefined;
      for (const line of lines) {
        bag = (await storeApi<{ data: BackendBag }>("/cart/items", { method: "POST", cartToken, body: line })).data;
      }
      if (!bag) throw new CommerceError("Nothing to add");
      return toCart(cartToken, bag);
    },
    updateCartLine: changeLine,
    removeCartLine: (cartToken, lineId) => changeLine(cartToken, lineId, 0),
  };
}

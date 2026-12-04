import "server-only";
import { hasPhoto, photo, type PhotoSlot } from "@/content/images";
import { fromMinor } from "@/lib/money";
import { CommerceError, type CommerceProvider, type Product, type ProductOption } from "./types";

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

const collection = { handle: "all", title: "Shop all", description: "MOVE, the Mounve fitted tee." };
const photosByColour = new Map<string, PhotoSlot>([
  ["black", "product-black"],
  ["white", "product-white"],
  ["brown", "product-brown"],
  ["rose pink", "product-rose"],
  ["beige", "product-beige"],
]);

const money = (price: number) => fromMinor(Math.round(price * 100), "INR");

export function createSavenkeyProvider(origin: string, vNeckSlug: string, roundNeckSlug: string): CommerceProvider {
  const base = new URL(origin);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("MOUNVE_API_ORIGIN must be an HTTP(S) origin without credentials or a path.");
  }
  const hostname = base.hostname.replace(/\.$/, "");
  if (hostname === "savenkey.com" || hostname.endsWith(".savenkey.com")) {
    throw new Error("MOUNVE_API_ORIGIN must point to the independent Mounve backend.");
  }
  const slugs = [vNeckSlug, roundNeckSlug];
  if (new Set(slugs).size !== 2 || slugs.some((slug) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) {
    throw new Error("Configure two distinct Savenkey product slugs for MOVE.");
  }

  async function fetchStyle(slug: string): Promise<BackendProduct | null> {
    const response = await fetch(new URL(`/api/products/${slug}`, base), {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 60 },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new CommerceError(`Savenkey catalog returned HTTP ${response.status}`);
    const payload = await response.json() as { success?: boolean; data?: BackendProduct };
    if (!payload.success || payload.data?.slug !== slug || !Array.isArray(payload.data.variants)) {
      throw new CommerceError("Unexpected Savenkey catalog response");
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
        const slot = photosByColour.get(colour.toLowerCase());
        const asset = slot && hasPhoto(slot) ? photo(slot) : null;
        const image = asset && { url: asset.src, alt: asset.alt, width: asset.width, height: asset.height };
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
        { name: "Colour", values: [...options.colour.values()] },
        { name: "Size", values: [...options.size.values()] },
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

  async function cartUnavailable(): Promise<never> {
    throw new CommerceError("Savenkey cart is not connected", "Shopping bag is unavailable in this catalog preview.");
  }

  return {
    mode: "savenkey",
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
    async getCart() {
      return null;
    },
    createCart: cartUnavailable,
    addToCart: cartUnavailable,
    updateCartLine: cartUnavailable,
    removeCartLine: cartUnavailable,
  };
}

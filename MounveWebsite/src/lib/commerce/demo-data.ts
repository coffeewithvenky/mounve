/**
 * DEMO CATALOGUE — NOT REAL PRODUCT DATA.
 *
 * One product, MOVE, with three options (Neck type, Colour, Size). Prices,
 * stock levels and images are placeholders used only when the Savenkey catalog is not configured, so the storefront can
 * be developed and tested end to end. Images are temporary crops of the concept
 * board (scripts/extract-concept-images.mjs) and are keyed by colour, so the
 * same colour shows the same placeholder across products.
 */
import { conceptImage, photo, type SiteImage } from "@/content/images";
import type { Collection, Image, Product, ProductVariant } from "./types";

export const DEMO_CURRENCY = "INR";

/** The five Mounve colourways. Swatch hex values are approximations until the final fabric swatches are sampled. */
export const DEMO_COLOURS: Record<string, string> = {
  Black: "#1F1C1B",
  White: "#F4F1EA",
  Brown: "#4B3026",
  "Rose Pink": "#D9B0B1",
  Beige: "#D6C2A6",
};

export const DEMO_SIZES = ["XS", "S", "M", "L", "XL"];

/**
 * Per colour: [flat studio shot (grid image), on-model shot (hover), editorial shot].
 * White and Beige share the cream placeholders until real photography is imported.
 */
const COLOUR_IMAGES: Record<string, SiteImage[]> = {
  Black: [photo("product-black"), photo("card-black"), conceptImage("board-model-black")],
  White: [photo("product-white"), photo("card-white"), conceptImage("board-hero-ivory-portrait")],
  Brown: [photo("product-brown"), photo("card-brown"), conceptImage("lifestyle-chocolate")],
  "Rose Pink": [photo("product-rose"), photo("card-rose"), conceptImage("board-model-blush")],
  Beige: [photo("product-beige"), photo("card-beige"), conceptImage("board-hero-ivory-portrait")],
};

export const NECK_OPTION = "Neck type";
export const DEMO_NECKS = ["V-Neck", "Round Neck"];

type Seed = {
  handle: string;
  title: string;
  description: string;
  price: number;
  colours: string[];
  necks: string[];
  tags: string[];
  /** variant keys "Neck/Colour/Size" that are sold out */
  soldOut?: string[];
  /** variant keys with low stock */
  low?: string[];
  updatedAt: string;
};

// The whole range is one product: MOVE. Price and stock are still DEMO values.
const SEEDS: Seed[] = [
  {
    handle: "move",
    title: "MOVE",
    description:
      "MOVE is Mounve's fitted tee for women, in a V-neck or a round neck and five colours. Move with ease. Own the day. Unbothered, free. Never fade away. Vibe your way. Evolve and stay.",
    price: 1490,
    colours: ["Black", "White", "Brown", "Rose Pink", "Beige"],
    necks: DEMO_NECKS,
    tags: ["move"],
    soldOut: ["V-Neck/Brown/XS", "V-Neck/Rose Pink/XL", "Round Neck/Black/XL"],
    low: ["V-Neck/Beige/M", "Round Neck/White/L"],
    updatedAt: "2026-10-05",
  },
];

const slug = (s: string) => s.toLowerCase().replace(/\s+/g, "-");

function image({ src, width, height, alt }: SiteImage): Image {
  return { url: src, width, height, alt };
}

function buildProduct(seed: Seed, index: number): Product {
  const money = (n: number) => ({ amount: n.toFixed(2), currencyCode: DEMO_CURRENCY });
  const variants: ProductVariant[] = [];
  for (const neck of seed.necks) {
    for (const colour of seed.colours) {
      const [primary] = COLOUR_IMAGES[colour] ?? [];
      for (const size of DEMO_SIZES) {
        const key = `${neck}/${colour}/${size}`;
        const soldOut = seed.soldOut?.includes(key) ?? false;
        const low = seed.low?.includes(key) ?? false;
        variants.push({
          id: `demo-${index}-${slug(neck)}-${slug(colour)}-${size}`,
          title: `${neck} / ${colour} / ${size}`,
          availableForSale: !soldOut,
          quantityAvailable: soldOut ? 0 : low ? 2 : 24,
          selectedOptions: [
            { name: NECK_OPTION, value: neck },
            { name: "Colour", value: colour },
            { name: "Size", value: size },
          ],
          price: money(seed.price),
          compareAtPrice: null,
          image: primary ? { ...image(primary), alt: `${seed.title} in ${colour}` } : null,
        });
      }
    }
  }
  const productImages = seed.colours.flatMap((colour) =>
    // Alt names the product and colour first, then describes the shot.
    (COLOUR_IMAGES[colour] ?? []).map((img) => ({ ...image(img), alt: `${seed.title} in ${colour}: ${img.alt}`, colour })),
  );
  return {
    id: `demo-product-${index}`,
    handle: seed.handle,
    title: seed.title,
    description: seed.description,
    options: [
      { name: NECK_OPTION, values: seed.necks.map((n) => ({ name: n })) },
      { name: "Colour", values: seed.colours.map((c) => ({ name: c, swatch: DEMO_COLOURS[c] })) },
      { name: "Size", values: DEMO_SIZES.map((s) => ({ name: s })) },
    ],
    variants,
    images: productImages,
    priceRange: { min: money(seed.price), max: money(seed.price) },
    availableForSale: variants.some((v) => v.availableForSale),
    // Unverified, so intentionally empty: the UI never presents guessed claims.
    details: { fabric: null, care: null, fit: null },
    tags: seed.tags,
    updatedAt: seed.updatedAt,
  };
}

export const DEMO_PRODUCTS: Product[] = SEEDS.map(buildProduct);

export const DEMO_COLLECTIONS: Collection[] = [
  { handle: "all", title: "Shop all", description: "MOVE, the Mounve fitted tee." },
];

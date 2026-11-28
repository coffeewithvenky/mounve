import concept from "./concept-images.json";
import photos from "./photo-manifest.json";

/**
 * Resolves a landing-page photo slot: the imported real photo when it exists
 * (npm run photos), otherwise the concept placeholder. Slot specs live in
 * scripts/photo-slots.mjs; keep this fallback map in sync with them.
 */
export type SiteImage = { src: string; width: number; height: number; alt: string };

type ConceptKey = keyof typeof concept;

const FALLBACK = {
  // 01 Hero
  "hero-white": "board-hero-ivory",
  "hero-white-portrait": "board-hero-ivory-portrait",
  // 02–04 Categories
  "category-v-neck": "section-core-tees",
  "category-round-neck": "section-pastel-edit",
  "category-colours": "section-neutrals",
  // 05 Fit
  "fit-back": "board-fit-back",
  // 06 Colour story, 07 Fabric detail
  "colour-hangers": "board-hangers",
  "fabric-detail": "section-fabric",
  // 08 Product grid (flat shots)
  "product-black": "board-product-black",
  "product-white": "board-product-cream",
  "product-brown": "board-product-espresso",
  "product-rose": "board-product-blush",
  "product-beige": "board-product-cream",
  // On-model per colour
  "card-black": "card-black",
  "card-white": "card-cream",
  "card-brown": "board-model-espresso",
  "card-rose": "card-blush",
  "card-beige": "card-cream",
  // 09–10 Lifestyle
  "story-lifestyle": "section-lifestyle",
  "story-secondary": "section-secondary",
} as const satisfies Record<string, ConceptKey>;

export type PhotoSlot = keyof typeof FALLBACK;

const imported = photos as Partial<Record<string, SiteImage>>;

export function photo(slot: PhotoSlot): SiteImage {
  return imported[slot] ?? concept[FALLBACK[slot]];
}

/** True once a real photo has been imported for the slot. */
export function hasPhoto(slot: PhotoSlot): boolean {
  return Boolean(imported[slot]);
}

/** Any concept image by key (secondary gallery shots that have no photo slot). */
export function conceptImage(key: ConceptKey): SiteImage {
  return concept[key];
}

import type { Image, Money, Product } from "./commerce/types";
import { colourOptionName, imagesForColour, sizeOptionName } from "./variants";

/** Slim, serialisable shape for listing cards — avoids shipping full variant data to the client. */
export type ProductCardData = {
  handle: string;
  title: string;
  price: Money;
  priceVaries: boolean;
  soldOut: boolean;
  colours: { name: string; swatch?: string; image: Image | null; altImage: Image | null; available: boolean }[];
  /** Used when the product has no colour option. */
  image: Image | null;
  /** Optional second line under the title, e.g. the colour on a per-colour card. */
  subtitle?: string;
};

export function toCardData(product: Product): ProductCardData {
  const colourName = colourOptionName(product);
  const option = product.options.find((o) => o.name === colourName);
  const colours = (option?.values ?? []).map((v) => {
    const imgs = imagesForColour(product, v.name);
    return {
      name: v.name,
      swatch: v.swatch,
      image: imgs[0] ?? null,
      altImage: imgs[1] ?? null,
      available: product.variants.some(
        (variant) => variant.availableForSale && variant.selectedOptions.some((o) => o.name === colourName && o.value === v.name),
      ),
    };
  });
  return {
    handle: product.handle,
    title: product.title,
    price: product.priceRange.min,
    priceVaries: product.priceRange.min.amount !== product.priceRange.max.amount,
    soldOut: !product.availableForSale,
    colours,
    image: product.images[0] ?? null,
  };
}

/** "XS–XL" style range from the catalogue's size option values. */
export function sizeRange(products: Product[]): string | null {
  for (const p of products) {
    const name = sizeOptionName(p);
    const values = p.options.find((o) => o.name === name)?.values;
    if (values && values.length) {
      const first = values[0]!.name;
      const last = values[values.length - 1]!.name;
      return first === last ? first : `${first}–${last}`;
    }
  }
  return null;
}

/** Unique colours across products, each linked to a representative product. */
export function catalogueColours(products: Product[]) {
  const seen = new Map<string, { name: string; swatch?: string; product: { handle: string; title: string; image: Image | null } }>();
  for (const p of products) {
    const card = toCardData(p);
    for (const c of card.colours) {
      if (!seen.has(c.name) && c.available) {
        seen.set(c.name, { name: c.name, swatch: c.swatch, product: { handle: p.handle, title: p.title, image: c.image } });
      }
    }
  }
  return [...seen.values()];
}

/** One card per colour: lets a single-product range fill a grid, each card opening that colour. */
export function colourCards(product: Product): ProductCardData[] {
  const card = toCardData(product);
  if (card.colours.length < 2) return [card];
  return card.colours.map((c) => ({ ...card, colours: [c], image: c.image, subtitle: c.name }));
}

import type { Product, ProductVariant } from "./commerce/types";

/** Option name -> chosen value. Missing keys mean "not chosen yet". */
export type Selection = Record<string, string>;

const COLOUR_RE = /^colou?r$/i;
const SIZE_RE = /^size$/i;
const NECK_RE = /^neck(\s*type)?$/i;

export function isColourOption(name: string) {
  return COLOUR_RE.test(name);
}
export function isSizeOption(name: string) {
  return SIZE_RE.test(name);
}

export function isNeckOption(name: string) {
  return NECK_RE.test(name);
}

export function colourOptionName(product: Product): string | undefined {
  return product.options.find((o) => isColourOption(o.name))?.name;
}
export function sizeOptionName(product: Product): string | undefined {
  return product.options.find((o) => isSizeOption(o.name))?.name;
}

function matches(variant: ProductVariant, selection: Selection): boolean {
  return Object.entries(selection).every(([name, value]) =>
    variant.selectedOptions.some((o) => o.name === name && o.value === value),
  );
}

/** Returns the variant only when EVERY product option has been chosen. */
export function findVariant(product: Product, selection: Selection): ProductVariant | undefined {
  if (product.options.some((o) => !selection[o.name])) return undefined;
  return product.variants.find((v) => matches(v, selection));
}

/**
 * Whether choosing `value` for `optionName`, combined with the other current
 * choices, can still lead to a purchasable variant.
 */
export function isValueAvailable(
  product: Product,
  selection: Selection,
  optionName: string,
  value: string,
): boolean {
  const next = { ...selection, [optionName]: value };
  return product.variants.some((v) => v.availableForSale && matches(v, next));
}

/** Whether the value exists at all (in any stock state) for the current other choices. */
export function valueExists(product: Product, selection: Selection, optionName: string, value: string) {
  const next = { ...selection, [optionName]: value };
  return product.variants.some((v) => matches(v, next));
}

/**
 * Initial selection for a product page. Pre-selects colour (from the URL or the
 * first in-stock colour) but deliberately leaves size unchosen unless the product
 * has a single size — shoppers should consciously choose their size.
 */
export function initialSelection(product: Product, requested: Selection = {}): Selection {
  const selection: Selection = {};
  for (const option of product.options) {
    const wanted = requested[option.name];
    if (wanted && option.values.some((v) => v.name === wanted)) {
      selection[option.name] = wanted;
    }
  }
  const colour = colourOptionName(product);
  if (colour && !selection[colour]) {
    const firstAvailable = product.variants.find((v) => v.availableForSale) ?? product.variants[0];
    const value = firstAvailable?.selectedOptions.find((o) => o.name === colour)?.value;
    if (value) selection[colour] = value;
  }
  for (const option of product.options) {
    if (!selection[option.name] && option.values.length === 1 && option.values[0]) {
      selection[option.name] = option.values[0].name;
    }
  }
  return selection;
}

/**
 * Applies a new choice.
 * - Changing colour keeps the size only if it's still purchasable in the new
 *   colour (and chosen neck type); otherwise size is cleared so the shopper never silently holds a
 *   sold-out variant.
 * - Choosing any other option never discards the colour. A sold-out size simply
 *   resolves to an "unavailable" state. Other choices are cleared only when
 *   the combination doesn't exist at all.
 */
export function applyChoice(product: Product, selection: Selection, optionName: string, value: string): Selection {
  const next: Selection = { ...selection, [optionName]: value };
  const snapshot = { ...next };
  const changingColour = isColourOption(optionName);
  for (const option of product.options) {
    if (option.name === optionName) continue;
    const chosen = next[option.name];
    if (!chosen) continue;
    // Judge every option against the same snapshot so clearing one never changes the verdict on another.
    // Neck type is a deliberate choice about the garment's shape: it only goes if that neck doesn't come in the colour.
    const keep =
      changingColour && !isNeckOption(option.name)
        ? isValueAvailable(product, snapshot, option.name, chosen)
        : valueExists(product, snapshot, option.name, chosen);
    if (!keep) delete next[option.name];
  }
  return next;
}

export type PurchaseState =
  | { kind: "incomplete"; missing: string[] }
  | { kind: "unavailable"; variant: ProductVariant }
  | { kind: "available"; variant: ProductVariant; lowStock: boolean };

export const LOW_STOCK_THRESHOLD = 3;

export function purchaseState(product: Product, selection: Selection): PurchaseState {
  const missing = product.options.filter((o) => !selection[o.name]).map((o) => o.name);
  if (missing.length) return { kind: "incomplete", missing };
  const variant = findVariant(product, selection);
  if (!variant) return { kind: "incomplete", missing: product.options.map((o) => o.name) };
  if (!variant.availableForSale) return { kind: "unavailable", variant };
  const lowStock = variant.quantityAvailable !== null && variant.quantityAvailable <= LOW_STOCK_THRESHOLD;
  return { kind: "available", variant, lowStock };
}

/** Images for a colour, falling back to all images when none are tagged. */
export function imagesForColour(product: Product, colour: string | undefined) {
  if (!colour) return product.images;
  const tagged = product.images.filter((i) => i.colour === colour);
  return tagged.length ? tagged : product.images;
}

export function swatchFor(product: Product, colour: string): string | undefined {
  const option = product.options.find((o) => isColourOption(o.name));
  return option?.values.find((v) => v.name === colour)?.swatch;
}

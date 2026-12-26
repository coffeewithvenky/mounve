import { SIZES } from "@mounve/shared";
import { parseCount } from "./format";
import type { Variant } from "./types";

/** `from` is the number on screen when editing began, so the API can refuse if sales have changed it. */
export type StockEdits = Record<string, { value: string; from: number }>;

const sizeRank = (size: string) => (SIZES as readonly string[]).indexOf(size);

/** Colours down, sizes across: how garment stock is counted. */
export function stockGrid(variants: Variant[]) {
  const sizes = [...new Set(variants.map((v) => v.size))].sort((a, b) => sizeRank(a) - sizeRank(b));
  const colours = [...new Map(variants.map((v) => [v.color, v.colorHex]))].sort(([a], [b]) => a.localeCompare(b));
  return {
    sizes,
    rows: colours.map(([color, colorHex]) => ({
      color,
      colorHex,
      cells: sizes.map((size) => variants.find((v) => v.color === color && v.size === size) ?? null),
    })),
  };
}

export function changedStock(edits: StockEdits) {
  const changes: { id: string; stock: number; expectedStock: number }[] = [];
  const invalid: string[] = [];
  for (const [id, { value, from }] of Object.entries(edits)) {
    const stock = parseCount(value);
    if (stock === null) invalid.push(id);
    else if (stock !== from) changes.push({ id, stock, expectedStock: from });
  }
  return { changes, invalid };
}

/** e.g. MOVEVNECK-ROSEPINK-M. The API rejects duplicates. */
export const suggestSku = (slug: string, color: string, size: string): string =>
  [slug.replace(/-/g, ""), color.replace(/[^a-z0-9]/gi, ""), size].join("-").toUpperCase().slice(0, 50);

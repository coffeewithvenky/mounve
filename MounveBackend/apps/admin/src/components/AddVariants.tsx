"use client";

import { useState } from "react";
import { SIZES } from "@mounve/shared";
import { api } from "@/lib/api";
import { parseCount, plural } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { suggestSku } from "@/lib/stock";
import type { Product } from "@/lib/types";
import { Field, FormDialog, useToast } from "./ui";

export function AddVariants({ productPath, product, onAdded }: { productPath: string; product: Product; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Add a colour or size
      </button>
      {open && <AddDialog productPath={productPath} product={product} onAdded={onAdded} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddDialog({ productPath, product, onAdded, onClose }: { productPath: string; product: Product; onAdded: () => void; onClose: () => void }) {
  const toast = useToast();
  const [color, setColor] = useState("");
  const [hex, setHex] = useState("#000000");
  const [picked, setPicked] = useState<string[]>([]);
  const [stock, setStock] = useState("0");
  const { busy, error, run } = useAction();

  // Matching an existing colour, whatever the capitals, keeps its name and swatch.
  const existing = product.variants.find((v) => v.color.toLowerCase() === color.trim().toLowerCase());
  const taken = product.variants.filter((v) => v.color === existing?.color).map((v) => v.size);
  const sizes = picked.filter((size) => !taken.includes(size));

  const add = () =>
    run(async () => {
      const units = parseCount(stock);
      if (!sizes.length) throw new Error("Choose at least one size.");
      if (units === null) throw new Error("Stock must be a whole number from 0 up.");
      const name = existing?.color ?? color.trim();
      try {
        for (const size of sizes) {
          await api.post(`${productPath}/variants`, { color: name, colorHex: existing?.colorHex ?? hex, size, stock: units, sku: suggestSku(product.slug, name, size) });
        }
      } finally {
        // If one was refused, the ones before it were still added.
        onAdded();
      }
      toast(`${name}: ${plural(sizes.length, "size")} added`);
      onClose();
    });

  return (
    <FormDialog title="Add a colour or size" submitLabel={sizes.length ? `Add ${plural(sizes.length, "size")}` : "Add"} busy={busy} error={error} onClose={onClose} onSubmit={() => void add()}>
      <div className="field-row">
        <Field label="Colour" hint={existing ? "Already on this product. Pick the sizes to add." : undefined}>
          {(id, hintId) => <input id={id} aria-describedby={hintId} required minLength={2} maxLength={50} value={color} onChange={(e) => setColor(e.target.value)} />}
        </Field>
        <Field label="Swatch">
          {(id) => <input id={id} type="color" disabled={Boolean(existing)} value={existing?.colorHex ?? hex} onChange={(e) => setHex(e.target.value)} />}
        </Field>
      </div>
      <fieldset>
        <legend>Sizes</legend>
        <div className="size-picks">
          {SIZES.map((size) => (
            <label className="choice" key={size}>
              <input
                type="checkbox"
                disabled={taken.includes(size)}
                checked={taken.includes(size) || picked.includes(size)}
                onChange={(e) => setPicked((all) => (e.target.checked ? [...all, size] : all.filter((s) => s !== size)))}
              />
              {size}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Stock for each size">{(id) => <input id={id} inputMode="numeric" required value={stock} onChange={(e) => setStock(e.target.value)} />}</Field>
    </FormDialog>
  );
}

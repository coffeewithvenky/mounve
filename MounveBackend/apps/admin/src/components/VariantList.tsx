"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { parseRupees, rupees } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import type { Variant } from "@/lib/types";
import { Field, FormDialog, useToast } from "./ui";

export function VariantList({ productPath, variants, price, onChanged }: { productPath: string; variants: Variant[]; price: number; onChanged: () => void }) {
  const [editing, setEditing] = useState<{ variant: Variant; mode: "price" | "remove" }>();
  const special = variants.filter((v) => v.price !== null).length;
  return (
    <>
      <p className="muted">
        {special ? `${special} of ${variants.length} have their own price. The rest cost ${rupees(price)}.` : `Every colour and size costs ${rupees(price)}.`}
      </p>
      <details>
        <summary>Show all {variants.length}</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Colour and size</th>
                <th>SKU</th>
                <th className="num">Price</th>
                <th>
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v) => (
                <tr key={v.id}>
                  <td>
                    {v.color}, {v.size}
                  </td>
                  <td className="break">{v.sku}</td>
                  <td className="num">{rupees(v.price ?? price)}</td>
                  <td className="num">
                    <button type="button" className="btn btn-quiet" aria-label={`Change price of ${v.color}, ${v.size}`} onClick={() => setEditing({ variant: v, mode: "price" })}>
                      Change price
                    </button>
                    <button type="button" className="btn btn-quiet" aria-label={`Remove ${v.color}, ${v.size}`} onClick={() => setEditing({ variant: v, mode: "remove" })}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      {editing && (
        <VariantDialog
          key={editing.variant.id + editing.mode}
          {...editing}
          path={`${productPath}/variants/${editing.variant.id}`}
          productPrice={price}
          onClose={() => setEditing(undefined)}
          onChanged={onChanged}
        />
      )}
    </>
  );
}

function VariantDialog(props: { variant: Variant; mode: "price" | "remove"; path: string; productPrice: number; onClose: () => void; onChanged: () => void }) {
  const { variant, mode, path, productPrice, onClose, onChanged } = props;
  const toast = useToast();
  const [price, setPrice] = useState(variant.price === null ? "" : String(variant.price));
  const { busy, error, run } = useAction();
  const name = `${variant.color}, ${variant.size}`;
  const finish = (message: string) => {
    toast(message);
    onChanged();
    onClose();
  };

  if (mode === "remove") {
    return (
      <FormDialog
        title={`Remove ${name}?`}
        submitLabel="Remove"
        danger
        busy={busy}
        error={error}
        onClose={onClose}
        onSubmit={() =>
          void run(async () => {
            await api.delete(path);
            finish(`${name} removed`);
          })
        }
      >
        <p>If anyone has ordered it, it can&apos;t be removed. Set its stock to 0 instead.</p>
      </FormDialog>
    );
  }
  return (
    <FormDialog
      title={`Price of ${name}`}
      submitLabel="Save price"
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() =>
        void run(async () => {
          const value = price.trim() ? parseRupees(price) : null;
          if (price.trim() && value === null) throw new Error("Enter the price in rupees, such as 1490.");
          await api.patch(path, { price: value });
          finish("Price saved. The shop updates within a minute.");
        })
      }
    >
      <Field label="Price in rupees" hint={`Leave empty to use the product's price, ${rupees(productPrice)}.`}>
        {(id, hintId) => <input id={id} aria-describedby={hintId} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />}
      </Field>
    </FormDialog>
  );
}

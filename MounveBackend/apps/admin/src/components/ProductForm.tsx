"use client";

import Link from "next/link";
import { useState } from "react";
import { parseRupees, slugify } from "@/lib/format";
import { useAction, useLoad } from "@/lib/hooks";
import type { Category, Data, Product } from "@/lib/types";
import { Field, Notice } from "./ui";

export interface ProductValues {
  name: string;
  slug: string;
  description: string;
  price: number;
  /** null when the product isn't on sale at a reduced price. */
  compareAtPrice: number | null;
  categoryId: string;
}

export function ProductForm({ product, submitLabel, onSave }: { product?: Product; submitLabel: string; onSave: (values: ProductValues) => Promise<void> }) {
  const categories = useLoad<Data<Category[]>>("/admin/categories");
  const [name, setName] = useState(product?.name ?? "");
  const [slug, setSlug] = useState(product?.slug);
  const [description, setDescription] = useState(product?.description ?? "");
  const [price, setPrice] = useState(product ? String(product.price) : "");
  const [was, setWas] = useState(product?.compareAtPrice ? String(product.compareAtPrice) : "");
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? "");
  const { busy, error, run } = useAction();

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          const parsed = parseRupees(price);
          const compareAtPrice = was.trim() ? parseRupees(was) : null;
          if (parsed === null) throw new Error("Enter the price in rupees, such as 1490.");
          if (was.trim() && (compareAtPrice === null || compareAtPrice <= parsed)) throw new Error("The price before the sale must be higher than the price.");
          await onSave({ name, slug: slug ?? slugify(name), description, price: parsed, compareAtPrice, categoryId });
        });
      }}
    >
      <Field label="Name">
        {(id) => <input id={id} required minLength={2} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Web name" hint={product ? "Fixed, because the shop finds the product by this name." : "The shop finds the product by this name, and it can't be changed later."}>
        {(id, hintId) => (
          <input id={id} aria-describedby={hintId} required readOnly={Boolean(product)} pattern="[a-z0-9\-]{2,}" title="Small letters, numbers and hyphens" value={slug ?? slugify(name)} onChange={(e) => setSlug(e.target.value)} />
        )}
      </Field>
      <Field label="Description">
        {(id) => <textarea id={id} required minLength={10} maxLength={5000} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />}
      </Field>
      <div className="field-row">
        <Field label="Price in rupees" hint="Including GST.">
          {(id, hintId) => <input id={id} aria-describedby={hintId} inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} />}
        </Field>
        <Field label="Price before sale" hint="Shown crossed out. Leave empty when there's no sale.">
          {(id, hintId) => <input id={id} aria-describedby={hintId} inputMode="decimal" value={was} onChange={(e) => setWas(e.target.value)} />}
        </Field>
      </div>
      <Field label="Category" hint={categories.body && !categories.body.data.length ? <Link href="/products/categories">Add a category first</Link> : undefined}>
        {(id, hintId) => (
          <select id={id} aria-describedby={hintId} required value={categories.body ? categoryId : ""} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="" disabled>
              {categories.body ? "Choose a category" : "Loading…"}
            </option>
            {categories.body?.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {(error ?? categories.error) && <Notice tone="error">{error ?? categories.error}</Notice>}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

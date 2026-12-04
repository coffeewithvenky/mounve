"use client";

import { useEffect, useMemo, useState } from "react";
import type { Product } from "@/lib/commerce/types";
import { formatMoney } from "@/lib/money";
import { track } from "@/lib/analytics";
import {
  applyChoice,
  colourOptionName,
  imagesForColour,
  initialSelection,
  isNeckOption,
  isValueAvailable,
  purchaseState,
  sizeOptionName,
  valueExists,
  type Selection,
} from "@/lib/variants";
import { useCart } from "@/components/cart/CartProvider";
import { Icon } from "@/components/Icon";
import { ProductGallery } from "./ProductGallery";
import { ColourSelector } from "./ColourSelector";
import { SizeSelector } from "./SizeSelector";
import { SizeGuideButton } from "./SizeGuide";

export function ProductView({
  product,
  requested,
  canAddToBag,
  children,
}: {
  product: Product;
  requested: Selection;
  canAddToBag: boolean;
  /** Server-rendered details (description, accordions) placed under the form. */
  children?: React.ReactNode;
}) {
  const { add } = useCart();
  const colourName = colourOptionName(product);
  const sizeName = sizeOptionName(product);
  const neckName = product.options.find((o) => isNeckOption(o.name))?.name;
  const [selection, setSelection] = useState<Selection>(() => initialSelection(product, requested));
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  const state = purchaseState(product, selection);
  const variant = state.kind === "incomplete" ? undefined : state.variant;
  const price = variant?.price ?? product.priceRange.min;
  const images = useMemo(
    () => imagesForColour(product, colourName ? selection[colourName] : undefined),
    [product, colourName, selection],
  );
  const maxQty = Math.min(10, variant?.quantityAvailable ?? 10);

  useEffect(() => {
    track({ name: "view_item", item: { productId: product.id, name: product.title } });
  }, [product.id, product.title]);

  // Keep the URL shareable without triggering navigation.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, opt] of [
      ["neck", neckName],
      ["colour", colourName],
      ["size", sizeName],
    ] as const) {
      const v = opt ? selection[opt] : undefined;
      if (v) params.set(key, v);
      else params.delete(key);
    }
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [selection, neckName, colourName, sizeName]);

  const choose = (optionName: string, value: string) => {
    setStatus(null);
    const next = applyChoice(product, selection, optionName, value);
    setSelection(next);
    const v = purchaseState(product, next);
    if (v.kind !== "incomplete") {
      setQuantity((q) => Math.min(q, Math.max(1, Math.min(10, v.variant.quantityAvailable ?? 10))));
      track({
        name: "select_variant",
        item: { productId: product.id, variantId: v.variant.id, name: product.title, price: Number(v.variant.price.amount), currency: v.variant.price.currencyCode },
      });
    }
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddToBag) return;
    if (state.kind === "incomplete") {
      setStatus({ kind: "error", text: `Please choose a ${state.missing.join(" and ").toLowerCase()}.` });
      return;
    }
    if (state.kind === "unavailable") {
      setStatus({ kind: "error", text: "This combination is sold out." });
      return;
    }
    setSubmitting(true);
    setStatus(null);
    try {
      const result = await add(state.variant.id, quantity, {
        productId: product.id,
        variantId: state.variant.id,
        name: product.title,
        price: Number(state.variant.price.amount),
        currency: state.variant.price.currencyCode,
      });
      setStatus(result.ok ? { kind: "success", text: "Added to your bag." } : { kind: "error", text: result.error });
    } catch {
      setStatus({ kind: "error", text: "We couldn't add this to your bag. Please try again." });
    } finally {
      setSubmitting(false);
    }
  };

  const firstMissing = state.kind === "incomplete" ? state.missing[0] : undefined;
  const buttonLabel =
    state.kind === "unavailable"
      ? "Sold out"
      : firstMissing
        ? `Select ${firstMissing === sizeName ? "a size" : firstMissing === colourName ? "a colour" : firstMissing.toLowerCase()}`
        : submitting
          ? "Adding…"
          : "Add to bag";

  return (
    <div className="pdp__grid">
      <ProductGallery images={images} title={product.title} />
      <div className="pdp__info">
        <div style={{ display: "grid", gap: 10 }}>
          <h1 className="pdp__title">{product.title}</h1>
          <p className="pdp__price">
            {formatMoney(price)}
            {variant?.compareAtPrice && Number(variant.compareAtPrice.amount) > Number(price.amount) && (
              <s className="muted" style={{ marginLeft: 10 }}>
                <span className="visually-hidden">Was </span>
                {formatMoney(variant.compareAtPrice)}
              </s>
            )}
          </p>
        </div>

        <form onSubmit={onSubmit} style={{ display: "grid", gap: 24 }} noValidate>
          {product.options.map((option) => {
            if (option.name === colourName) {
              return (
                <ColourSelector
                  key={option.name}
                  option={option}
                  value={selection[option.name]}
                  isAvailable={(v) => isValueAvailable(product, {}, option.name, v)}
                  onChange={(v) => choose(option.name, v)}
                />
              );
            }
            if (option.name === sizeName) {
              return (
                <SizeSelector
                  key={option.name}
                  option={option}
                  value={selection[option.name]}
                  isAvailable={(v) => isValueAvailable(product, selection, option.name, v)}
                  exists={(v) => valueExists(product, selection, option.name, v)}
                  onChange={(v) => choose(option.name, v)}
                  sizeGuide={<SizeGuideButton />}
                />
              );
            }
            return (
              <fieldset key={option.name} className="option">
                <legend className="option__legend">
                  <span>
                    {option.name}: <strong>{selection[option.name] ?? `Choose ${option.name.toLowerCase()}`}</strong>
                  </span>
                </legend>
                <div className="sizes sizes--wide">
                  {option.values.map((v) => {
                    const available = isValueAvailable(product, selection, option.name, v.name);
                    return (
                      <label key={v.name} className={`size${available ? "" : " size--unavailable"}`}>
                        <input
                          type="radio"
                          name={option.name}
                          value={v.name}
                          checked={selection[option.name] === v.name}
                          onChange={() => choose(option.name, v.name)}
                          aria-label={`${v.name}${available ? "" : ", sold out"}`}
                        />
                        <span aria-hidden="true">{v.name}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}

          <Availability state={state} />

          {canAddToBag ? (
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <div className="qty" role="group" aria-label="Quantity">
                <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} aria-label="Decrease quantity">
                  <Icon name="minus" size={16} />
                </button>
                <output aria-live="polite" aria-label="Quantity">
                  {quantity}
                </output>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  disabled={quantity >= maxQty || state.kind !== "available"}
                  aria-label="Increase quantity"
                >
                  <Icon name="plus" size={16} />
                </button>
              </div>
              <button
                type="submit"
                className="btn"
                style={{ flex: "1 1 200px" }}
                disabled={submitting || state.kind === "unavailable"}
                aria-describedby="add-status"
              >
                {buttonLabel}
              </button>
            </div>
          ) : <p className="small muted">Catalog preview. Shopping bag and checkout are unavailable.</p>}
          <p id="add-status" className={`status${status?.kind === "error" ? " status--error" : ""}`} role="status">
            {status?.text}
          </p>
        </form>
        {children}
      </div>
    </div>
  );
}

function Availability({ state }: { state: ReturnType<typeof purchaseState> }) {
  if (state.kind === "incomplete") return null;
  if (state.kind === "unavailable") return <p className="availability availability--out">Sold out in this combination</p>;
  if (state.lowStock && state.variant.quantityAvailable !== null)
    return <p className="availability availability--low">Low stock: only {state.variant.quantityAvailable} left</p>;
  return <p className="availability">In stock</p>;
}

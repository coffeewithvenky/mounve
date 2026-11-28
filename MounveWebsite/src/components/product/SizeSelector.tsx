"use client";

import type { ProductOption } from "@/lib/commerce/types";

/**
 * Unavailable sizes stay selectable so shoppers can see they're sold out, but
 * they are announced as such, struck through and dashed (not colour-only),
 * and the add-to-cart button refuses them.
 */
export function SizeSelector({
  option,
  value,
  isAvailable,
  exists,
  onChange,
  sizeGuide,
}: {
  option: ProductOption;
  value: string | undefined;
  isAvailable: (v: string) => boolean;
  exists: (v: string) => boolean;
  onChange: (v: string) => void;
  sizeGuide?: React.ReactNode;
}) {
  return (
    <fieldset className="option">
      <legend className="option__legend">
        <span>
          Size: <strong>{value ?? "Choose a size"}</strong>
        </span>
      </legend>
      <div className="sizes">
        {option.values
          .filter((v) => exists(v.name))
          .map((v) => {
            const available = isAvailable(v.name);
            return (
              <label key={v.name} className={`size${available ? "" : " size--unavailable"}`}>
                <input
                  type="radio"
                  name="size"
                  value={v.name}
                  checked={value === v.name}
                  onChange={() => onChange(v.name)}
                  aria-label={`${v.name}${available ? "" : ", sold out"}`}
                />
                <span aria-hidden="true">{v.name}</span>
              </label>
            );
          })}
      </div>
      {sizeGuide}
    </fieldset>
  );
}

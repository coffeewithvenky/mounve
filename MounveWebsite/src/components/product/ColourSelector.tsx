"use client";

import type { ProductOption } from "@/lib/commerce/types";

export function ColourSelector({
  option,
  value,
  isAvailable,
  onChange,
}: {
  option: ProductOption;
  value: string | undefined;
  isAvailable: (v: string) => boolean;
  onChange: (v: string) => void;
}) {
  return (
    <fieldset className="option">
      <legend className="option__legend">
        <span>
          Colour: <strong>{value ?? "Choose a colour"}</strong>
        </span>
      </legend>
      <div className="swatches">
        {option.values.map((v) => {
          const available = isAvailable(v.name);
          return (
            <label key={v.name} className="swatch" title={v.name}>
              <input
                type="radio"
                name="colour"
                value={v.name}
                checked={value === v.name}
                onChange={() => onChange(v.name)}
                aria-label={`${v.name}${available ? "" : ", sold out"}`}
              />
              <span
                className="swatch__chip"
                aria-hidden="true"
                style={{
                  ["--chip" as string]: v.swatch ?? "#ddd",
                  width: 40,
                  height: 40,
                  opacity: available ? 1 : 0.45,
                }}
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

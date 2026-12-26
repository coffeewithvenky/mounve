"use client";

import { useState } from "react";
import { ApiError, api } from "@/lib/api";
import { count, plural } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { changedStock, stockGrid, type StockEdits } from "@/lib/stock";
import type { Variant } from "@/lib/types";
import { Notice, Swatch, useToast } from "./ui";

export function StockGrid({ productPath, variants, onSaved }: { productPath: string; variants: Variant[]; onSaved: () => void }) {
  const toast = useToast();
  const [edits, setEdits] = useState<StockEdits>({});
  const { busy, error, run } = useAction();
  const { sizes, rows } = stockGrid(variants);
  const { changes, invalid } = changedStock(edits);

  const save = () =>
    run(async () => {
      if (invalid.length) throw new Error("Stock must be a whole number from 0 up.");
      const saved: string[] = [];
      const failed: string[] = [];
      let reason = "";
      for (const { id, ...change } of changes) {
        try {
          await api.patch(`${productPath}/variants/${id}`, change);
          saved.push(id);
        } catch (err) {
          const v = variants.find((x) => x.id === id);
          failed.push(`${v?.color}, ${v?.size}`);
          reason = err instanceof Error ? err.message : "";
          if (!(err instanceof ApiError && err.status === 409)) break;
          // Sold since: drop the edit so the refreshed number shows.
          saved.push(id);
        }
      }
      setEdits((all) => Object.fromEntries(Object.entries(all).filter(([id]) => !saved.includes(id))));
      onSaved();
      if (failed.length) throw new Error(`Not saved for ${failed.join("; ")}. ${reason}`);
      toast("Stock saved");
    });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="table-wrap">
        <table className="stock-grid">
          <thead>
            <tr>
              <th scope="col">Colour</th>
              {sizes.map((size) => (
                <th scope="col" key={size}>
                  {size}
                </th>
              ))}
              <th scope="col" className="num">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.color}>
                <th scope="row">
                  <span className="colour">
                    <Swatch hex={row.colorHex} />
                    {row.color}
                  </span>
                </th>
                {row.cells.map((v, i) =>
                  v ? (
                    <td key={v.id}>
                      <input
                        aria-label={`${row.color}, ${v.size}`}
                        inputMode="numeric"
                        className={[v.stock === 0 && "sold-out", changes.some((c) => c.id === v.id) && "changed"].filter(Boolean).join(" ") || undefined}
                        aria-invalid={invalid.includes(v.id) || undefined}
                        value={edits[v.id]?.value ?? String(v.stock)}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const { value } = e.target;
                          setEdits((all) => ({ ...all, [v.id]: { value, from: all[v.id]?.from ?? v.stock } }));
                        }}
                      />
                    </td>
                  ) : (
                    <td key={sizes[i]} className="muted">
                      <span aria-label="Not made">–</span>
                    </td>
                  ),
                )}
                <td className="num">{count(row.cells.reduce((sum, v) => sum + (v?.stock ?? 0), 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Units in unpaid orders are already taken off these numbers. They come back if the order isn&apos;t paid within about two hours.</p>
      {error && <Notice tone="error">{error}</Notice>}
      {(changes.length > 0 || invalid.length > 0) && (
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : changes.length ? `Save ${plural(changes.length, "change")}` : "Save changes"}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => setEdits({})}>
            Undo
          </button>
        </div>
      )}
    </form>
  );
}

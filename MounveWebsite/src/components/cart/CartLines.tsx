"use client";

import Link from "next/link";
import type { CartLine } from "@/lib/commerce/types";
import { formatMoney } from "@/lib/money";
import { Icon } from "@/components/Icon";
import { Img } from "@/components/Img";
import { useCart } from "./CartProvider";

const MAX_QTY = 10;

export function CartLines({ lines, onNavigate }: { lines: CartLine[]; onNavigate?: () => void }) {
  const { update, pendingLines } = useCart();
  return (
    <ul className="cart-lines" role="list">
      {lines.map((line) => {
        const m = line.merchandise;
        const pending = pendingLines.has(line.id);
        const cap = Math.min(MAX_QTY, m.quantityAvailable ?? MAX_QTY);
        const options = m.selectedOptions.map((o) => `${o.name}: ${o.value}`).join(" · ");
        return (
          <li key={line.id} className="cart-line" data-pending={pending}>
            <Link href={`/products/${m.productHandle}`} className="cart-line__img" onClick={onNavigate} tabIndex={-1} aria-hidden="true">
              {m.image && <Img src={m.image.url} alt="" width={168} height={224} sizes="84px" />}
            </Link>
            <div className="cart-line__body">
              <div className="cart-line__top">
                <Link href={`/products/${m.productHandle}`} className="cart-line__title" onClick={onNavigate}>
                  {m.productTitle}
                </Link>
                <span>{formatMoney(line.cost)}</span>
              </div>
              <span className="muted">{options}</span>
              {!line.available && (
                <span className="status--error">Sold out in this quantity. Choose fewer, or remove it to check out.</span>
              )}
              {line.quantity > 1 && <span className="muted">{formatMoney(m.price)} each</span>}
              <div className="cart-line__controls">
                <div className="qty qty--sm" role="group" aria-label={`Quantity for ${m.productTitle}, ${options}`}>
                  <button
                    type="button"
                    onClick={() => update(line.id, line.quantity - 1)}
                    disabled={pending}
                    aria-label={line.quantity === 1 ? "Remove item" : "Decrease quantity"}
                  >
                    <Icon name="minus" size={16} />
                  </button>
                  <output aria-live="polite">{line.quantity}</output>
                  <button
                    type="button"
                    onClick={() => update(line.id, line.quantity + 1)}
                    disabled={pending || line.quantity >= cap}
                    aria-label="Increase quantity"
                  >
                    <Icon name="plus" size={16} />
                  </button>
                </div>
                <button type="button" className="linklike" onClick={() => update(line.id, 0)} disabled={pending}>
                  Remove<span className="visually-hidden"> {m.productTitle}</span>
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

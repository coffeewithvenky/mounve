"use client";

import { Icon } from "@/components/Icon";
import { useCart } from "./CartProvider";

export function CartButton() {
  const { cart, open } = useCart();
  const count = cart?.totalQuantity ?? 0;
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={open}
      aria-label={count ? `Shopping bag, ${count} ${count === 1 ? "item" : "items"}` : "Shopping bag, empty"}
      aria-haspopup="dialog"
    >
      <Icon name="bag" />
      <span className="bag-count" aria-hidden="true">
        {count}
      </span>
    </button>
  );
}

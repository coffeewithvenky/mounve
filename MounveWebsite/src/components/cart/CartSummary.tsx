"use client";

import Link from "next/link";
import type { Bag } from "@/lib/commerce/types";
import { formatMoney, toMinor } from "@/lib/money";
import { track } from "@/lib/analytics";

/** Subtotal and the way to checkout. Without a real shop behind it, checkout is honestly disabled. */
export function CartSummary({ cart, onNavigate }: { cart: Bag; onNavigate?: () => void }) {
  const blocked = cart.lines.some((line) => !line.available);
  const onCheckout = () => {
    track({
      name: "begin_checkout",
      value: toMinor(cart.subtotal.amount) / 100,
      currency: cart.subtotal.currencyCode,
      itemCount: cart.totalQuantity,
    });
    onNavigate?.();
  };

  return (
    <div className="summary">
      <div className="summary__row summary__row--total">
        <span>Subtotal</span>
        <span>{formatMoney(cart.subtotal)}</span>
      </div>
      <p className="small muted">Prices include GST. Delivery is added at checkout.</p>
      {cart.checkoutUrl ? (
        blocked ? (
          <button type="button" className="btn btn--block" disabled>
            Checkout
          </button>
        ) : (
          <Link className="btn btn--block" href={cart.checkoutUrl} onClick={onCheckout}>
            Checkout
          </Link>
        )
      ) : (
        <>
          <button type="button" className="btn btn--block" disabled aria-describedby="checkout-unavailable">
            Checkout
          </button>
          <p id="checkout-unavailable" className="small muted">
            This is a preview with sample products, so orders can&apos;t be placed yet.
          </p>
        </>
      )}
    </div>
  );
}

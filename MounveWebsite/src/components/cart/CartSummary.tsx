"use client";

import type { Cart } from "@/lib/commerce/types";
import { formatMoney, toMinor } from "@/lib/money";
import { track } from "@/lib/analytics";

/** Subtotal + checkout. Checkout is the provider's hosted flow; when unconfigured it is honestly disabled. */
export function CartSummary({ cart }: { cart: Cart }) {
  const onCheckout = () =>
    track({
      name: "begin_checkout",
      value: toMinor(cart.subtotal.amount) / 100,
      currency: cart.subtotal.currencyCode,
      itemCount: cart.totalQuantity,
    });

  return (
    <div className="summary">
      <div className="summary__row summary__row--total">
        <span>Subtotal</span>
        <span>{formatMoney(cart.subtotal)}</span>
      </div>
      <p className="small muted">Shipping and taxes are calculated at checkout.</p>
      {cart.checkoutUrl ? (
        <a className="btn btn--block" href={cart.checkoutUrl} onClick={onCheckout}>
          Checkout
        </a>
      ) : (
        <>
          <button type="button" className="btn btn--block" disabled aria-describedby="checkout-unavailable">
            Checkout
          </button>
          <p id="checkout-unavailable" className="small muted">
            Checkout isn&apos;t connected in this preview. Orders can&apos;t be placed until the store&apos;s commerce
            provider is configured.
          </p>
        </>
      )}
    </div>
  );
}

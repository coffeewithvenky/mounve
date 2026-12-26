"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import { useCart } from "./CartProvider";
import { CartLines } from "./CartLines";
import { CartSummary } from "./CartSummary";

/**
 * Native <dialog> gives focus trapping, Escape-to-close, an inert background
 * and focus restoration for free. Slide animation is pure CSS.
 */
export function CartDrawer() {
  const { cart, isOpen, close, error, loading } = useCart();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  const lines = cart?.lines ?? [];

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby="cart-title"
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="drawer__panel">
        <div className="drawer__head">
          <h2 id="cart-title" className="drawer__title">
            Your bag{cart && cart.totalQuantity > 0 ? ` (${cart.totalQuantity})` : ""}
          </h2>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close bag">
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer__body">
          {error && (
            <p className="status status--error" role="alert">
              {error}
            </p>
          )}
          {loading ? (
            <p className="muted">Loading your bag…</p>
          ) : lines.length ? (
            <CartLines lines={lines} onNavigate={close} />
          ) : (
            <div className="empty">
              <p className="display" style={{ fontSize: "var(--fs-lg)" }}>
                Your bag is empty
              </p>
              <Link href="/collections/all" className="btn btn--ghost" onClick={close}>
                Shop New In
              </Link>
            </div>
          )}
        </div>
        {cart && lines.length > 0 && (
          <div className="drawer__foot">
            <CartSummary cart={cart} onNavigate={close} />
            <p style={{ textAlign: "center", marginTop: 8 }}>
              <Link href="/cart" className="textlink" onClick={close}>
                View bag
              </Link>
            </p>
          </div>
        )}
      </div>
    </dialog>
  );
}

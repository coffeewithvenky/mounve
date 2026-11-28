"use client";

import Link from "next/link";
import { useCart } from "./CartProvider";
import { CartLines } from "./CartLines";
import { CartSummary } from "./CartSummary";

export function CartPageView() {
  const { cart, loading, error } = useCart();
  const lines = cart?.lines ?? [];

  return (
    <div className="cart-page container">
      <header className="page-head">
        <h1>Your bag</h1>
      </header>
      {error && (
        <p className="status status--error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p className="muted" role="status">
          Loading your bag…
        </p>
      ) : lines.length && cart ? (
        <div className="cart-page__grid">
          <CartLines lines={lines} />
          <aside className="panel" aria-label="Order summary">
            <CartSummary cart={cart} />
          </aside>
        </div>
      ) : (
        <div className="empty">
          <p>Your bag is empty.</p>
          <Link href="/collections/all" className="btn">
            Shop New In
          </Link>
        </div>
      )}
    </div>
  );
}

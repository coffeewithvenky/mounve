"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductCard } from "@/components/product/ProductCard";
import type { ProductCardData } from "@/lib/product-card";
import { getWishlistProducts } from "@/lib/wishlist-actions";
import { useWishlist } from "./WishlistProvider";

export function WishlistView() {
  const { handles, ready } = useWishlist();
  const [products, setProducts] = useState<ProductCardData[] | null>(null);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    getWishlistProducts(handles).then((p) => !cancelled && setProducts(p));
    return () => {
      cancelled = true;
    };
  }, [handles, ready]);

  return (
    <div className="container" style={{ paddingBottom: "var(--space-8)" }}>
      <header className="page-head">
        <h1>Wishlist</h1>
        <p className="small muted">Saved on this device.</p>
      </header>
      {products === null ? (
        <p className="muted" role="status">
          Loading your wishlist…
        </p>
      ) : products.length ? (
        <ul className="product-grid" role="list">
          {products.map((p) => (
            <li key={p.handle}>
              <ProductCard product={p} sizes="(min-width: 1024px) 25vw, 50vw" />
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <p>You haven&apos;t saved anything yet.</p>
          <Link href="/collections/all" className="btn">
            Shop all
          </Link>
        </div>
      )}
    </div>
  );
}

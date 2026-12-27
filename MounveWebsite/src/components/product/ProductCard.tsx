"use client";

import Link from "next/link";
import { useState } from "react";
import { Img } from "@/components/Img";
import { WishlistButton } from "@/components/wishlist/WishlistButton";
import { formatMoney } from "@/lib/money";
import type { ProductCardData } from "@/lib/product-card";

export function ProductCard({
  product,
  initialColour,
  eager = false,
  sizes = "(min-width: 1024px) 25vw, (min-width: 768px) 50vw, 78vw",
  variant = "default",
}: {
  product: ProductCardData;
  initialColour?: string;
  eager?: boolean;
  sizes?: string;
  /** "showcase": homepage grid styling (flat shot on cream, centred text, no wishlist). */
  variant?: "default" | "showcase";
}) {
  const startIndex = Math.max(0, product.colours.findIndex((c) => c.name === initialColour));
  const [index, setIndex] = useState(startIndex);
  const colour = product.colours[index];
  const image = colour?.image ?? product.image;
  const alt = colour?.altImage;
  const href = colour ? `/products/${product.handle}?colour=${encodeURIComponent(colour.name)}` : `/products/${product.handle}`;

  return (
    <article className={`product-card product-card--${variant}`}>
      <div className="product-card__media">
        <Link href={href} tabIndex={-1} aria-hidden="true" className="product-card__image-link">
          {image && <Img loading={eager ? "eager" : "lazy"} key={image.url} src={image.url} alt="" width={image.width} height={image.height} sizes={sizes} />}
          {alt && <Img className="product-card__alt" src={alt.url} alt="" width={alt.width} height={alt.height} sizes={sizes} />}
        </Link>
        {variant === "default" && <WishlistButton handle={product.handle} title={product.title} />}
      </div>
      <div className="product-card__body">
        <h3 className="product-card__title">
          <Link href={href}>{product.title}</Link>
        </h3>
        {product.subtitle && <p className="product-card__subtitle muted">{product.subtitle}</p>}
        <p className="product-card__price">
          {product.priceVaries && <span className="muted">From </span>}
          {formatMoney(product.price)}
          {product.soldOut && <span className="product-card__flag"> · Sold out</span>}
        </p>
        {product.colours.length > 1 && (
          <div className="mini-swatches" role="group" aria-label={`Colours for ${product.title}`}>
            {product.colours.map((c, i) => (
              <button
                key={c.name}
                type="button"
                aria-pressed={i === index}
                aria-label={`${c.name}${c.available ? "" : " (sold out)"}`}
                title={c.name}
                onClick={() => setIndex(i)}
                style={{ ["--chip" as string]: c.swatch ?? "#ddd" }}
              >
                <span />
              </button>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

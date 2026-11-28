import Link from "next/link";
import { ProductCard } from "@/components/product/ProductCard";
import { campaign } from "@/content/campaign";
import type { ProductCardData } from "@/lib/product-card";

/** 08 Product grid: flat studio shots, name, price and colours. Swipeable row on phones. */
export function ProductGrid({ products }: { products: ProductCardData[] }) {
  if (!products.length) return null;
  const { products: copy } = campaign;
  return (
    <section className="section productgrid" data-tone="calm" aria-labelledby="products-title">
      <div className="wash wash--bestsellers" aria-hidden="true" />
      <div className="container">
        <div className="productgrid__head">
          <h2 id="products-title" className="visually-hidden">
            {copy.title}
          </h2>
          <Link href={copy.cta.href} className="textlink">
            {copy.cta.label}
          </Link>
        </div>
        <ul className="productgrid__list" role="list">
          {products.map((p) => (
            <li key={`${p.handle}-${p.subtitle ?? ""}`} data-reveal>
              <ProductCard product={p} variant="showcase" sizes="(min-width: 1024px) 18vw, (min-width: 640px) 40vw, 70vw" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

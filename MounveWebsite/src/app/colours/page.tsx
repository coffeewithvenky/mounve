import type { Metadata } from "next";
import Link from "next/link";
import { commerce } from "@/lib/commerce";
import { catalogueColours, colourCards } from "@/lib/product-card";
import { ColourFabric } from "@/components/home/ColourFabric";
import { ProductGrid } from "@/components/home/ProductGrid";

export const metadata: Metadata = {
  title: "Colours",
  description: "Explore the Mounve colour palette.",
  alternates: { canonical: "/colours" },
};

export const revalidate = 300;

export default async function ColoursPage() {
  const products = await commerce.getProducts({ limit: 48 });
  const colours = catalogueColours(products);
  return (
    <>
      <div className="container">
        <header className="page-head">
          <h1>Colours</h1>
          <p className="lede">Shop the range by shade.</p>
        </header>
        <nav aria-label="Shop by colour" className="filters">
          {colours.map((c) => (
            <Link key={c.name} href={`/collections/all?colour=${encodeURIComponent(c.name)}`} className="chip">
              <span className="chip__dot" style={{ ["--chip" as string]: c.swatch ?? "#ddd" }} aria-hidden="true" />
              {c.name}
            </Link>
          ))}
        </nav>
      </div>
      <ColourFabric available={colours.map((c) => c.name)} />
      <ProductGrid products={products.flatMap(colourCards)} />
    </>
  );
}

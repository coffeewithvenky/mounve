import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { commerce } from "@/lib/commerce";
import { catalogueColours, toCardData } from "@/lib/product-card";
import { colourOptionName } from "@/lib/variants";
import { ProductCard } from "@/components/product/ProductCard";

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ colour?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const collection = await commerce.getCollection(handle);
  if (!collection) return { title: "Collection not found" };
  return {
    title: collection.title,
    description: collection.description || undefined,
    alternates: { canonical: `/collections/${handle}` },
  };
}

export default async function CollectionPage({ params, searchParams }: Props) {
  const [{ handle }, { colour }] = await Promise.all([params, searchParams]);
  const [collection, products, collections] = await Promise.all([
    commerce.getCollection(handle),
    commerce.getProducts({ collection: handle }),
    commerce.getCollections(),
  ]);
  if (!collection) notFound();

  const colours = catalogueColours(products);
  const filtered = colour
    ? products.filter((p) => {
        const name = colourOptionName(p);
        return p.variants.some((v) => v.availableForSale && v.selectedOptions.some((o) => o.name === name && o.value === colour));
      })
    : products;
  const base = `/collections/${handle}`;

  return (
    <div className="container" style={{ paddingBottom: "var(--space-8)" }}>
      <header className="page-head">
        <p className="eyebrow" style={{ margin: 0 }}>
          Shop
        </p>
        <h1>{collection.title}</h1>
        {collection.description && <p className="lede">{collection.description}</p>}
      </header>

      <nav aria-label="Collections" className="filters">
        {collections.map((c) => (
          <Link key={c.handle} href={`/collections/${c.handle}`} className="chip" aria-current={c.handle === handle ? "true" : undefined}>
            {c.title}
          </Link>
        ))}
      </nav>

      {colours.length > 1 && (
        <nav aria-label="Filter by colour" className="filters">
          <Link href={base} className="chip" aria-current={!colour ? "true" : undefined}>
            All colours
          </Link>
          {colours.map((c) => (
            <Link
              key={c.name}
              href={`${base}?colour=${encodeURIComponent(c.name)}`}
              className="chip"
              aria-current={colour === c.name ? "true" : undefined}
            >
              <span className="chip__dot" style={{ ["--chip" as string]: c.swatch ?? "#ddd" }} aria-hidden="true" />
              {c.name}
            </Link>
          ))}
        </nav>
      )}

      <p className="small muted" style={{ marginBottom: 16 }} aria-live="polite">
        {filtered.length} {filtered.length === 1 ? "product" : "products"}
        {colour ? ` in ${colour}` : ""}
      </p>

      {filtered.length ? (
        <ul className="product-grid" role="list">
          {filtered.map((p, index) => (
            <li key={p.handle}>
              <ProductCard eager={index === 0} product={toCardData(p)} initialColour={colour} sizes={filtered.length === 1 ? "(max-width: 560px) 100vw, (min-width: 1024px) 25vw, 50vw" : "(min-width: 1024px) 25vw, 50vw"} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <p>Nothing here yet{colour ? ` in ${colour}` : ""}.</p>
          <Link href="/collections/all" className="btn btn--ghost">
            Shop all
          </Link>
        </div>
      )}
    </div>
  );
}

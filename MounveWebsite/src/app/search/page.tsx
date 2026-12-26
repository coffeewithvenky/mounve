import type { Metadata } from "next";
import { commerce } from "@/lib/commerce";
import { toCardData } from "@/lib/product-card";
import { ProductCard } from "@/components/product/ProductCard";
import { withBasePath } from "@/lib/base-path";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const query = q.trim().slice(0, 100);
  const results = query ? await commerce.getProducts({ query }) : [];

  return (
    <div className="container" style={{ paddingBottom: "var(--space-8)" }}>
      <header className="page-head">
        <h1>Search</h1>
        <form role="search" action={withBasePath("/search")} className="newsletter__row" style={{ maxWidth: 560 }}>
          <label htmlFor="search-q" className="visually-hidden">
            Search products
          </label>
          <input id="search-q" className="input" type="search" name="q" defaultValue={query} placeholder="Search tees, colours…" autoFocus />
          <button className="btn" type="submit">
            Search
          </button>
        </form>
      </header>
      {query && (
        <p className="small muted" style={{ marginBottom: 16 }} role="status">
          {results.length} {results.length === 1 ? "result" : "results"} for “{query}”
        </p>
      )}
      {results.length > 0 && (
        <ul className="product-grid" role="list">
          {results.map((p) => (
            <li key={p.handle}>
              <ProductCard product={toCardData(p)} sizes="(min-width: 1024px) 25vw, 50vw" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

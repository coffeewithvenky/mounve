import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { commerce } from "@/lib/commerce";
import { toCardData } from "@/lib/product-card";
import { site, siteUrl } from "@/lib/site";
import { withBasePath } from "@/lib/base-path";
import { ProductView } from "@/components/product/ProductView";
import { ProductCard } from "@/components/product/ProductCard";

function offerUrl(handle: string, options: { name: string; value: string }[]) {
  const url = new URL(`${siteUrl}/products/${handle}`);
  for (const { name, value } of options) {
    if (name === "Neck type") url.searchParams.set("neck", value);
    if (name === "Colour") url.searchParams.set("colour", value);
    if (name === "Size") url.searchParams.set("size", value);
  }
  return url.href;
}

type Props = {
  params: Promise<{ handle: string }>;
  searchParams: Promise<{ neck?: string; colour?: string; size?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const product = await commerce.getProduct(handle);
  if (!product) return { title: "Product not found" };
  const image = product.images[0];
  return {
    title: product.title,
    description: product.description.slice(0, 160),
    alternates: { canonical: `/products/${product.handle}` },
    openGraph: {
      type: "website",
      url: `${siteUrl}/products/${product.handle}`,
      title: product.title,
      description: product.description.slice(0, 160),
      images: image && !image.url.endsWith(".svg") ? [{ url: image.url, width: image.width, height: image.height, alt: image.alt }] : undefined,
    },
  };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const [{ handle }, query] = await Promise.all([params, searchParams]);
  const product = await commerce.getProduct(handle);
  if (!product) notFound();
  const related = await commerce.getRelatedProducts(product, 4);

  const requested: Record<string, string> = {};
  if (query.neck) requested["Neck type"] = query.neck;
  if (query.colour) requested["Colour"] = query.colour;
  if (query.size) requested["Size"] = query.size;

  // Structured data from real product data only.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProductGroup",
    name: product.title,
    description: product.description,
    url: `${siteUrl}/products/${product.handle}`,
    brand: { "@type": "Brand", name: site.name },
    productGroupID: product.id,
    variesBy: product.options.map((o) => (o.name === "Colour" ? "https://schema.org/color" : o.name === "Size" ? "https://schema.org/size" : o.name)),
    hasVariant: product.variants.map((v) => ({
      "@type": "Product",
      sku: v.id,
      name: `${product.title} — ${v.title}`,
      image: v.image ? new URL(withBasePath(v.image.url), siteUrl).toString() : undefined,
      color: v.selectedOptions.find((o) => o.name === "Colour")?.value,
      size: v.selectedOptions.find((o) => o.name === "Size")?.value,
      additionalProperty: v.selectedOptions
        .filter((o) => o.name === "Neck type")
        .map((o) => ({ "@type": "PropertyValue", name: o.name, value: o.value })),
      offers: {
        "@type": "Offer",
        price: v.price.amount,
        priceCurrency: v.price.currencyCode,
        availability: v.availableForSale ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        url: offerUrl(product.handle, v.selectedOptions),
      },
    })),
  };

  const { fabric, care, fit } = product.details;

  return (
    <div className="pdp container">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <ol>
          <li>
            <Link href="/">Home</Link>
          </li>
          <li>
            <Link href="/collections/all">Shop</Link>
          </li>
          <li aria-current="page">{product.title}</li>
        </ol>
      </nav>

      <ProductView product={product} requested={requested}>
        <div className="accordion">
          <details open>
            <summary>Description</summary>
            <div className="accordion__body">
              <p>{product.description}</p>
            </div>
          </details>
          <details>
            <summary>Fabric &amp; care</summary>
            <div className="accordion__body">
              {fabric || care ? (
                <>
                  {fabric && <p>{fabric}</p>}
                  {care && <p>{care}</p>}
                </>
              ) : (
                <p>Fabric composition and care instructions will be listed here once confirmed.</p>
              )}
            </div>
          </details>
          <details>
            <summary>Fit</summary>
            <div className="accordion__body">
              {fit ? <p>{fit}</p> : <p>Garment measurements for this style will be published from verified product data.</p>}
              <Link href="/fit-guide" className="textlink">
                Read the fit guide
              </Link>
            </div>
          </details>
          <details>
            <summary>Delivery &amp; returns</summary>
            <div className="accordion__body">
              <p>Delivery options and costs are shown at checkout.</p>
              <Link href="/pages/shipping-returns" className="textlink">
                Shipping &amp; returns policy
              </Link>
            </div>
          </details>
        </div>
      </ProductView>

      {related.length > 0 && (
        <section className="related" aria-labelledby="related-title">
          <div className="section-head">
            <h2 id="related-title" style={{ fontSize: "var(--fs-lg)" }}>
              You may also like
            </h2>
          </div>
          <ul className="product-grid product-rail" role="list">
            {related.map((p) => (
              <li key={p.handle}>
                <ProductCard product={toCardData(p)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

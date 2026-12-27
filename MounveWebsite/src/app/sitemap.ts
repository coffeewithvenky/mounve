import type { MetadataRoute } from "next";
import { commerce } from "@/lib/commerce";
import { pages } from "@/content/pages";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, collections] = await Promise.all([commerce.getProducts({ limit: 250 }), commerce.getCollections()]);
  const url = (path: string) => `${siteUrl}${path}`;
  return [
    { url: url("/"), changeFrequency: "weekly", priority: 1 },
    { url: url("/contact") },
    { url: url("/fit-guide") },
    { url: url("/style") },
    { url: url("/colours") },
    ...collections.map((c) => ({ url: url(`/collections/${c.handle}`), changeFrequency: "weekly" as const })),
    ...products.map((p) => ({ url: url(`/products/${p.handle}`), lastModified: p.updatedAt })),
    ...Object.keys(pages).map((slug) => ({ url: url(`/pages/${slug}`) })),
  ];
}

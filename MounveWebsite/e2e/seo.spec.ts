import { expect, test } from "@playwright/test";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const site = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "") + base;

test("public URLs use the storefront base and private pages stay out of the sitemap", async ({ request, page }) => {
  const xml = await (await request.get(base + "/sitemap.xml")).text();
  expect(xml).toContain(`<loc>${site}/contact</loc>`);
  expect(xml).toContain(`<loc>${site}/products/move</loc>`);
  for (const path of ["cart", "order", "wishlist", "checkout", "search"]) {
    expect(xml).not.toContain(`<loc>${site}/${path}`);
  }
  const response = await page.goto(base + "/contact");
  if (process.env.NEXT_PUBLIC_NOINDEX === "true") {
    expect(response?.headers()["x-robots-tag"]).toContain("noindex");
  }
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", site + "/contact");
  await page.goto(base + "/collections/all");
  await expect(page.locator(".product-grid img").first()).toHaveAttribute("loading", "eager");
});

test("each MOVE offer links to its variant under one canonical product URL", async ({ page }) => {
  const path = "/products/move";
  await page.goto(base + path);
  const group = JSON.parse(await page.locator('script[type="application/ld+json"]').first().innerText());
  expect(group.url).toBe(site + path);
  expect(group.brand.name).toBe("Mounve");
  const links = new Set<string>();
  for (const variant of group.hasVariant) {
    const url = new URL(variant.offers.url);
    expect(url.origin + url.pathname).toBe(group.url);
    expect(url.searchParams.get("neck")).toBe(variant.additionalProperty[0].value);
    expect(url.searchParams.get("colour")).toBe(variant.color);
    expect(url.searchParams.get("size")).toBe(variant.size);
    links.add(url.href);
  }
  expect(links.size).toBeGreaterThan(1);
  expect(links.size).toBe(group.hasVariant.length);
  const offer = new URL(group.hasVariant[1].offers.url);
  await page.goto(offer.pathname + offer.search);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", group.url);
  await expect(page.locator('input[name="size"]:checked')).toHaveValue(offer.searchParams.get("size")!);
});

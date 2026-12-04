import { afterEach, describe, expect, it, vi } from "vitest";
import { createSavenkeyProvider } from "./savenkey";

const provider = createSavenkeyProvider("http://127.0.0.1:4000", "move-v", "move-round");

afterEach(() => vi.unstubAllGlobals());

function product(slug: string, price: number, inStock: boolean) {
  return Response.json({
    success: true,
    data: {
      slug,
      description: "MOVE fitted tee",
      price: 1290,
      compareAtPrice: 1590,
      updatedAt: "2026-12-01T00:00:00Z",
      variants: [{ id: slug, size: "M", color: "Black", colorHex: "#222222", price, inStock }],
    },
  });
}

describe("Savenkey MOVE catalog", () => {
  it("rejects the original Savenkey backend host", () => {
    expect(() => createSavenkeyProvider("https://api.savenkey.com.", "move-v", "move-round"))
      .toThrow("independent Mounve backend");
  });

  it("combines neckline products while keeping API variant IDs, prices and availability", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => url.pathname.endsWith("/move-v")
      ? product("move-v", 1390, true)
      : product("move-round", 1490, false)));

    const move = await provider.getProduct("move");
    expect(move?.options[0]).toEqual({
      name: "Neck type",
      values: [{ name: "V-Neck" }, { name: "Round Neck" }],
    });
    expect(move?.variants.map(({ id, price, availableForSale, quantityAvailable }) =>
      [id, price.amount, availableForSale, quantityAvailable],
    )).toEqual([
      ["move-v", "1390.00", true, null],
      ["move-round", "1490.00", false, null],
    ]);
    expect(move?.priceRange.max.amount).toBe("1490.00");
    await expect(provider.createCart()).rejects.toThrow("Savenkey cart is not connected");
  });

  it("keeps a published neckline visible when the other is missing", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => url.pathname.endsWith("/move-v")
      ? product("move-v", 1390, true)
      : new Response(null, { status: 404 })));

    const products = await provider.getProducts({ collection: "all", query: "black" });
    expect(products[0]?.variants.map(({ id }) => id)).toEqual(["move-v"]);
    await expect(provider.getProducts({ collection: "unrelated" })).resolves.toEqual([]);
  });

  it("reports API failures instead of silently substituting demo data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    await expect(provider.getProduct("move")).rejects.toThrow("HTTP 503");
  });
});

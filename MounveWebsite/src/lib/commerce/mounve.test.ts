import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMounveProvider } from "./mounve";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9, 203.0.113.7" }) }));

const provider = createMounveProvider("http://127.0.0.1:4000", "move-v", "move-round");

beforeEach(() => {
  vi.stubEnv("MOUNVE_API_ORIGIN", "http://127.0.0.1:4000");
  vi.stubEnv("STOREFRONT_API_KEY", "test-storefront-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const answer = (response: () => Response) => {
  const mock = vi.fn<(url: URL, init?: RequestInit) => Promise<Response>>(async () => response());
  vi.stubGlobal("fetch", mock);
  return mock;
};

function product(slug: string, price: number, inStock: boolean, sizes = ["M"], colours = ["Black"]) {
  return Response.json({
    success: true,
    data: {
      slug,
      description: "MOVE fitted tee",
      price: 1290,
      compareAtPrice: 1590,
      updatedAt: "2026-12-01T00:00:00Z",
      variants: colours.flatMap((color) =>
        sizes.map((size) => ({ id: slug + color + size, size, color, colorHex: "#222222", price, inStock })),
      ),
    },
  });
}

describe("MOVE catalogue", () => {
  it("combines neckline products while keeping API variant IDs, prices and availability", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) =>
      url.pathname.endsWith("/move-v") ? product("move-v", 1390, true) : product("move-round", 1490, false)));

    const move = await provider.getProduct("move");
    expect(move?.options[0]).toEqual({ name: "Neck type", values: [{ name: "V-Neck" }, { name: "Round Neck" }] });
    expect(move?.variants.map((v) => [v.id, v.price.amount, v.availableForSale, v.quantityAvailable])).toEqual([
      ["move-vBlackM", "1390.00", true, null],
      ["move-roundBlackM", "1490.00", false, null],
    ]);
    expect(move?.priceRange.max.amount).toBe("1490.00");
  });

  it("lists sizes from small to large and colours in the brand's order, whatever the API's order", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) =>
      product(url.pathname.split("/").at(-1)!, 1390, true, ["XL", "XS", "One Size", "M"], ["Lilac", "Beige", "Black"])));
    const move = await provider.getProduct("move");
    const names = (option: string) => move?.options.find((o) => o.name === option)?.values.map((v) => v.name);
    expect(names("Size")).toEqual(["XS", "M", "XL", "One Size"]);
    expect(names("Colour")).toEqual(["Black", "Beige", "Lilac"]);
  });

  it("keeps a published neckline visible when the other is missing", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) =>
      url.pathname.endsWith("/move-v") ? product("move-v", 1390, true) : new Response(null, { status: 404 })));
    const products = await provider.getProducts({ collection: "all", query: "black" });
    expect(products[0]?.variants.map(({ id }) => id)).toEqual(["move-vBlackM"]);
    await expect(provider.getProducts({ collection: "unrelated" })).resolves.toEqual([]);
  });

  it("reports API failures instead of silently substituting demo data", async () => {
    answer(() => new Response(null, { status: 503 }));
    await expect(provider.getProduct("move")).rejects.toThrow("HTTP 503");
  });
});

describe("bag", () => {
  const line = {
    id: "line-1", variantId: "v1", productSlug: "move-round", productName: "MOVE Round Neck", size: "M", color: "Black",
    quantity: 2, unitPrice: 149050, lineTotal: 298100, available: false,
  };
  const bag = { success: true, data: { lines: [line], subtotal: 298100 } };

  it("shows API lines as MOVE, with paise as rupees", async () => {
    const fetched = answer(() => Response.json(bag));
    const cart = await provider.getCart("secret-token");
    expect(cart).toMatchObject({ totalQuantity: 2, subtotal: { amount: "2981.00", currencyCode: "INR" }, checkoutUrl: "/checkout" });
    expect(cart?.lines[0]).toMatchObject({
      available: false,
      cost: { amount: "2981.00" },
      merchandise: { productTitle: "MOVE", productHandle: "move", variantTitle: "Round Neck / Black / M", price: { amount: "1490.50" } },
    });
    // The proxy adds the last address; earlier ones can be made up by the shopper.
    expect(fetched.mock.calls[0]![1]!.headers).toMatchObject({
      "X-Storefront-Key": "test-storefront-key",
      "X-Cart-Token": "secret-token",
      "X-Shopper-IP": "203.0.113.7",
    });
  });

  it("treats an expired bag as none, but never an outage", async () => {
    answer(() => Response.json({ success: false, code: "CART_NOT_FOUND", error: "Your bag has expired." }, { status: 404 }));
    await expect(provider.getCart("old")).resolves.toBeNull();
    answer(() => new Response("bad gateway", { status: 502 }));
    await expect(provider.getCart("old")).rejects.toThrow("502");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(provider.getCart("old")).rejects.toMatchObject({ code: "UNREACHABLE" });
  });

  it("passes on the API's messages for shoppers, and hides internal ones", async () => {
    answer(() => Response.json({ success: false, code: "OUT_OF_STOCK", error: "Only 1 left." }, { status: 409 }));
    await expect(provider.addToCart("t", [{ variantId: "v1", quantity: 2 }])).rejects.toMatchObject({ userMessage: "Only 1 left." });
    answer(() => Response.json({ success: false, error: "relation Cart does not exist" }, { status: 500 }));
    await expect(provider.addToCart("t", [{ variantId: "v1", quantity: 2 }])).rejects.toMatchObject({
      userMessage: "Something went wrong. Please try again.",
    });
  });
});

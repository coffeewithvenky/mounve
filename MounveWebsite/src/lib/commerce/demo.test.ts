import { describe, expect, it } from "vitest";
import { demoProvider } from "./demo";
import { DEMO_PRODUCTS } from "./demo-data";

const tee = DEMO_PRODUCTS.find((p) => p.handle === "move")!;
const variant = (title: string) => tee.variants.find((v) => v.title === title)!;

describe("demo cart", () => {
  it("adds lines and computes the subtotal in minor units", async () => {
    let cart = await demoProvider.createCart();
    cart = await demoProvider.addToCart(cart.id, [{ variantId: variant("V-Neck / Rose Pink / M").id, quantity: 2 }]);
    cart = await demoProvider.addToCart(cart.id, [{ variantId: variant("V-Neck / White / S").id, quantity: 1 }]);
    expect(cart.totalQuantity).toBe(3);
    expect(cart.subtotal).toEqual({ amount: "4470.00", currencyCode: "INR" });
    expect(cart.checkoutUrl).toBeNull();
  });

  it("merges repeat adds of the same variant", async () => {
    let cart = await demoProvider.createCart();
    cart = await demoProvider.addToCart(cart.id, [{ variantId: variant("V-Neck / Rose Pink / M").id, quantity: 1 }]);
    cart = await demoProvider.addToCart(cart.id, [{ variantId: variant("V-Neck / Rose Pink / M").id, quantity: 1 }]);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]!.quantity).toBe(2);
  });

  it("rejects sold-out variants", async () => {
    const cart = await demoProvider.createCart();
    await expect(demoProvider.addToCart(cart.id, [{ variantId: variant("V-Neck / Brown / XS").id, quantity: 1 }])).rejects.toThrow(/sold out/i);
  });

  it("rejects quantities above stock", async () => {
    const cart = await demoProvider.createCart();
    // V-Neck / Beige / M is low stock (2).
    await expect(demoProvider.addToCart(cart.id, [{ variantId: variant("V-Neck / Beige / M").id, quantity: 3 }])).rejects.toThrow();
  });

  it("ignores tampered cart ids and re-derives prices from the catalogue", async () => {
    const forged = "demo." + Buffer.from(JSON.stringify([{ v: variant("V-Neck / Rose Pink / M").id, q: 1, price: "1.00" }, { v: "nope", q: 5 }])).toString("base64url");
    const cart = await demoProvider.getCart(forged);
    expect(cart!.lines).toHaveLength(1);
    expect(cart!.subtotal.amount).toBe("1490.00");
    expect(await demoProvider.getCart("garbage")).toMatchObject({ lines: [] });
  });

  it("updates and removes lines", async () => {
    let cart = await demoProvider.addToCart((await demoProvider.createCart()).id, [{ variantId: variant("V-Neck / Rose Pink / M").id, quantity: 1 }]);
    const lineId = cart.lines[0]!.id;
    cart = await demoProvider.updateCartLine(cart.id, lineId, 4);
    expect(cart.totalQuantity).toBe(4);
    cart = await demoProvider.removeCartLine(cart.id, lineId);
    expect(cart.lines).toHaveLength(0);
  });
});

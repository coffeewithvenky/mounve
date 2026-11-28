import { describe, expect, it } from "vitest";
import { DEMO_PRODUCTS } from "./commerce/demo-data";
import { applyChoice, findVariant, initialSelection, isValueAvailable, purchaseState } from "./variants";

const tee = DEMO_PRODUCTS.find((p) => p.handle === "move")!;

describe("variant selection", () => {
  it("pre-selects an in-stock colour but never a size", () => {
    const sel = initialSelection(tee);
    expect(sel.Colour).toBe("Black");
    expect(sel.Size).toBeUndefined();
    expect(sel["Neck type"]).toBeUndefined();
    expect(purchaseState(tee, sel)).toEqual({ kind: "incomplete", missing: ["Neck type", "Size"] });
  });

  it("honours a valid requested colour and ignores invalid ones", () => {
    expect(initialSelection(tee, { Colour: "Beige" }).Colour).toBe("Beige");
    expect(initialSelection(tee, { Colour: "Neon" }).Colour).toBe("Black");
  });

  it("resolves a complete selection to the matching variant", () => {
    const v = findVariant(tee, { "Neck type": "V-Neck", Colour: "Rose Pink", Size: "M" });
    expect(v?.title).toBe("V-Neck / Rose Pink / M");
  });

  it("reports sold-out variants as unavailable", () => {
    expect(isValueAvailable(tee, { "Neck type": "V-Neck", Colour: "Brown" }, "Size", "XS")).toBe(false);
    expect(purchaseState(tee, { "Neck type": "V-Neck", Colour: "Brown", Size: "XS" }).kind).toBe("unavailable");
  });

  it("flags low stock", () => {
    const s = purchaseState(tee, { "Neck type": "V-Neck", Colour: "Beige", Size: "M" });
    expect(s.kind === "available" && s.lowStock).toBe(true);
  });

  it("keeps the size when switching to a colour that has it in stock", () => {
    const next = applyChoice(tee, { "Neck type": "V-Neck", Colour: "White", Size: "M" }, "Colour", "Rose Pink");
    expect(next).toEqual({ "Neck type": "V-Neck", Colour: "Rose Pink", Size: "M" });
  });

  it("keeps the colour when a sold-out size is chosen, and reports it unavailable", () => {
    const next = applyChoice(tee, { "Neck type": "V-Neck", Colour: "Rose Pink" }, "Size", "XL");
    expect(next).toEqual({ "Neck type": "V-Neck", Colour: "Rose Pink", Size: "XL" });
    expect(purchaseState(tee, next).kind).toBe("unavailable");
  });

  it("clears the size when the new colour is sold out in that size", () => {
    const next = applyChoice(tee, { "Neck type": "V-Neck", Colour: "White", Size: "XS" }, "Colour", "Brown");
    expect(next).toEqual({ "Neck type": "V-Neck", Colour: "Brown" });
  });

  it("keeps colour and size when the neck type changes", () => {
    const next = applyChoice(tee, { "Neck type": "V-Neck", Colour: "White", Size: "M" }, "Neck type", "Round Neck");
    expect(next).toEqual({ "Neck type": "Round Neck", Colour: "White", Size: "M" });
  });

  it("treats the same colour and size as sold out only for the neck type it is sold out in", () => {
    expect(purchaseState(tee, { "Neck type": "Round Neck", Colour: "Black", Size: "XL" }).kind).toBe("unavailable");
    expect(purchaseState(tee, { "Neck type": "V-Neck", Colour: "Black", Size: "XL" }).kind).toBe("available");
  });

  it("offers exactly five sizes, XS to XL, and two neck types", () => {
    expect(tee.options.find((o) => o.name === "Size")?.values.map((v) => v.name)).toEqual(["XS", "S", "M", "L", "XL"]);
    expect(tee.options.find((o) => o.name === "Neck type")?.values.map((v) => v.name)).toEqual(["V-Neck", "Round Neck"]);
  });
});

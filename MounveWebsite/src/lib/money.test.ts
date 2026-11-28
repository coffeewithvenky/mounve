import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";

describe("formatMoney", () => {
  it("drops decimals for whole amounts", () => {
    expect(formatMoney({ amount: "1199.00", currencyCode: "INR" })).toBe("₹1,199");
  });
  it("keeps two decimals otherwise", () => {
    expect(formatMoney({ amount: "12.50", currencyCode: "INR" })).toBe("₹12.50");
  });
});

import { describe, expect, it } from "vitest";
import { checkDetails, EMPTY_DETAILS } from "./details";
import { describeOrder } from "./order-state";

const good = { name: "Asha Rao", email: "asha@example.com", phone: "+91 98765-43210", line1: "12 Lake Road", line2: "", city: "Hyderabad", state: "Telangana", postalCode: "500001" };

describe("checkDetails", () => {
  it("accepts a complete address and points at each gap in an empty one", () => {
    expect(checkDetails(good)).toEqual({});
    expect(Object.keys(checkDetails(EMPTY_DETAILS)).sort()).toEqual(["city", "email", "line1", "name", "phone", "postalCode", "state"]);
  });
  it.each([["phone", "12345"], ["phone", "call me 9876543210"], ["postalCode", "012345"], ["email", "asha@example"], ["state", "Texas"], ["line2", "x".repeat(201)]])(
    "rejects %s %s", (field, value) => expect(Object.keys(checkDetails({ ...good, [field]: value }))).toEqual([field]));
});

describe("describeOrder", () => {
  const order = (status: string, paymentStatus: string) =>
    describeOrder({ status, paymentStatus, contact: { name: "A", email: "a@example.com", phone: "" } } as Parameters<typeof describeOrder>[0]);
  it("only thanks the shopper once the payment is confirmed", () => {
    expect(order("PENDING", "PENDING")).toMatchObject({ waiting: true, title: "Confirming your payment" });
    expect(order("CONFIRMED", "PAID")).toMatchObject({ waiting: false, title: "Thank you for your order" });
  });
  it("tells a paid cancellation from an unpaid one", () => {
    expect(order("CANCELLED", "PAID").text).toContain("money back");
    expect(order("CANCELLED", "FAILED").text).toContain("didn't receive a payment");
  });
});

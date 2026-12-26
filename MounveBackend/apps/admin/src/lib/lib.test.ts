import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { day, parseCount, parseRupees, rupees, slugify } from "./format";
import { actionsFor, refundable } from "./orders";
import { changedStock, stockGrid, suggestSku } from "./stock";
import type { OrderDetail, Refund, Variant } from "./types";

const order = (change: Partial<OrderDetail> = {}) =>
  ({ status: "PROCESSING", paymentStatus: "PAID", refundNeeded: false, razorpayPaymentId: "pay_1", total: 1589.1, refunds: [], ...change }) as OrderDetail;
const refund = (amount: number, status: Refund["status"]) => ({ amount, status }) as Refund;

describe("orders", () => {
  it("counts pending refunds as spent and ignores failed ones", () => {
    expect(refundable(order({ refunds: [refund(1000.1, "PENDING"), refund(500, "FAILED")] }))).toBe(589);
    expect(refundable(order({ refunds: [refund(1589.1, "PROCESSED")] }))).toBe(0);
  });

  it("offers only what the API will accept", () => {
    expect(actionsFor(order())).toMatchObject({ ship: true, cancel: true, refund: true, deliver: false, resolve: false });
    expect(actionsFor(order({ refundNeeded: true }))).toMatchObject({ ship: false, resolve: true });
    expect(actionsFor(order({ refunds: [refund(1589.1, "PENDING")] }))).toMatchObject({ ship: false, cancel: false, refund: false });
    expect(actionsFor(order({ status: "PENDING", paymentStatus: "PENDING", razorpayPaymentId: null }))).toMatchObject({ ship: false, cancel: true, refund: false, resend: false });
    expect(actionsFor(order({ status: "SHIPPED" }))).toMatchObject({ deliver: true, cancel: false, refund: true });
    expect(actionsFor(order({ status: "CANCELLED" }))).toMatchObject({ refund: true, resend: false, cancel: false });
  });
});

describe("stock", () => {
  const variant = (id: string, color: string, size: string, stock: number) => ({ id, color, size, stock, colorHex: "#000000" }) as Variant;

  it("lays sizes out in wearing order and leaves gaps for missing ones", () => {
    const grid = stockGrid([variant("1", "White", "XL", 1), variant("2", "Black", "S", 2), variant("3", "Black", "XL", 3)]);
    expect(grid.sizes).toEqual(["S", "XL"]);
    expect(grid.rows.map((r) => [r.color, r.cells.map((c) => c?.id ?? null)])).toEqual([["Black", ["2", "3"]], ["White", [null, "1"]]]);
  });

  it("sends the number that was on screen, skips unchanged cells and reports bad ones", () => {
    const { changes, invalid } = changedStock({ a: { value: "9", from: 5 }, b: { value: "5", from: 5 }, c: { value: "-1", from: 5 }, d: { value: "", from: 5 } });
    expect(changes).toEqual([{ id: "a", stock: 9, expectedStock: 5 }]);
    expect(invalid).toEqual(["c", "d"]);
  });

  it("suggests a readable SKU", () => expect(suggestSku("move-v-neck", "Rose Pink", "M")).toBe("MOVEVNECK-ROSEPINK-M"));
});

describe("format", () => {
  it("reads and writes rupees", () => {
    expect(rupees(149000)).toBe("₹1,49,000");
    expect(rupees(75.5)).toBe("₹75.50");
    expect(parseRupees("₹1,490.50")).toBe(1490.5);
    for (const bad of ["", "0", "-5", "1.234", "abc", "1e3"]) expect(parseRupees(bad)).toBeNull();
    expect(parseCount("007")).toBe(7);
    expect(parseCount("1.5")).toBeNull();
    expect(day("2026-12-01")).toBe("1 Dec");
    expect(slugify("  MOVE V-Neck! ")).toBe("move-v-neck");
  });
});

describe("session", () => {
  let calls: string[];
  let answers: Record<string, () => Response>;
  const reply = (status: number, body: object) => () => Response.json(body, { status });

  beforeEach(() => {
    vi.resetModules();
    calls = [];
    answers = {};
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      return answers[url]!();
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("renews once for several calls at the same time", async () => {
    answers["/api/auth/refresh"] = reply(200, { success: true, data: { accessToken: "t" } });
    answers["/api/x"] = reply(200, { success: true, data: 1 });
    const { api } = await import("./api");
    await Promise.all([api.get("/x"), api.get("/x"), api.get("/x")]);
    expect(calls.filter((c) => c === "/api/auth/refresh")).toHaveLength(1);
  });

  it("renews an expired token and repeats the call", async () => {
    let expired = false;
    answers["/api/auth/refresh"] = reply(200, { success: true, data: { accessToken: "t" } });
    answers["/api/x"] = () => {
      const res = expired ? reply(401, { success: false })() : reply(200, { success: true, data: 7 })();
      expired = !expired;
      return res;
    };
    const { api } = await import("./api");
    await api.get("/x");
    expect(await api.get("/x")).toMatchObject({ data: 7 });
  });

  it("reports a server fault as a fault, not as being signed out", async () => {
    answers["/api/auth/refresh"] = reply(503, {});
    const { api } = await import("./api");
    await expect(api.get("/x")).rejects.toMatchObject({ status: 503 });
    answers["/api/auth/refresh"] = reply(401, { success: false });
    await expect(api.get("/x")).rejects.toMatchObject({ status: 401 });
  });
});

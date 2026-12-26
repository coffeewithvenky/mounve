"use server";

import { cookies } from "next/headers";
import { CART_COOKIE } from "@/lib/cart/cookie";
import { StoreApiError, storeApi } from "@/lib/store-api";
import { checkDetails } from "./details";
import type { CheckoutDetails, Quote, RazorpayResponse, ShippingMethod, StartResult } from "./types";

const cartToken = async () => (await cookies()).get(CART_COOKIE)?.value;

/** Delivery options and totals for the current bag, or null if they can't be worked out now. */
export async function getQuote(): Promise<Quote | null> {
  const token = await cartToken();
  if (!token) return null;
  try {
    return (await storeApi<{ data: Quote }>("/checkout/quote", { method: "POST", cartToken: token })).data;
  } catch (err) {
    if (!(err instanceof StoreApiError)) throw err;
    return null;
  }
}

/** Reserves the stock and opens a payment. The API decides every amount. */
export async function startCheckout(
  details: CheckoutDetails,
  shippingMethod: ShippingMethod,
  expectedTotal: number,
  idempotencyKey: string,
): Promise<StartResult> {
  // Called from the browser, so nothing about the arguments can be assumed.
  const fields = ["name", "email", "phone", "line1", "line2", "city", "state", "postalCode"] as const;
  if (typeof details !== "object" || details === null || fields.some((f) => typeof details[f] !== "string") || Object.keys(checkDetails(details)).length) {
    return { kind: "error", message: "Please check your details and try again." };
  }
  const token = await cartToken();
  if (!token) return { kind: "error", message: "Your bag has expired. Please add your items again." };

  type Answer = { data: { status: "pay" | "paid"; orderToken: string; razorpayOrderId: string; razorpayKeyId: string; amount: number; currency: string } };
  try {
    const { data } = await storeApi<Answer>("/checkout", {
      method: "POST",
      cartToken: token,
      idempotencyKey: String(idempotencyKey),
      // Creating the payment is itself a call to Razorpay, which may be slow.
      timeoutMs: 25_000,
      body: {
        contact: { name: details.name, email: details.email, phone: details.phone },
        address: { line1: details.line1, line2: details.line2.trim() || undefined, city: details.city, state: details.state, postalCode: details.postalCode },
        shippingMethod,
        expectedTotal,
      },
    });
    return data.status === "paid" ? { kind: "paid", orderToken: data.orderToken } : { ...data, kind: "pay" };
  } catch (err) {
    if (!(err instanceof StoreApiError)) throw err;
    return { kind: "error", message: err.userMessage, quote: err.body.quote as Quote | undefined };
  }
}

/**
 * Tells the API the shopper is back from paying. The result isn't needed: the order page asks for
 * the order's real state, and Razorpay also tells the API directly.
 */
export async function reportPayment(response: RazorpayResponse): Promise<void> {
  try {
    await storeApi("/checkout/verify", {
      method: "POST",
      timeoutMs: 25_000,
      body: {
        razorpay_order_id: response.razorpay_order_id,
        razorpay_payment_id: response.razorpay_payment_id,
        razorpay_signature: response.razorpay_signature,
      },
    });
  } catch (err) {
    if (!(err instanceof StoreApiError)) throw err;
    console.error(err.message);
  }
}

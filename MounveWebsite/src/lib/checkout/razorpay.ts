import { site } from "@/lib/site";
import type { CheckoutDetails, RazorpayResponse, StartResult } from "./types";

type RazorpayWindow = { open(): void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayWindow;
  }
}

let loading: Promise<void> | null = null;

/** Razorpay's own script, which must come from their address. Loaded only on the checkout page. */
export function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      loading = null; // so pressing Pay again retries
      reject(new Error("Razorpay did not load"));
    };
    document.head.append(script);
  });
  return loading;
}

/** Opens the payment window. Resolves with the payment, or null if the shopper closed it. */
export async function takePayment(payment: Extract<StartResult, { kind: "pay" }>, details: CheckoutDetails): Promise<RazorpayResponse | null> {
  await loadRazorpay();
  return new Promise((resolve) => {
    new window.Razorpay!({
      key: payment.razorpayKeyId,
      order_id: payment.razorpayOrderId,
      amount: payment.amount,
      currency: payment.currency,
      name: site.name,
      prefill: { name: details.name, email: details.email, contact: details.phone },
      theme: { color: "#4b372e" },
      handler: (response: RazorpayResponse) => resolve(response),
      modal: { ondismiss: () => resolve(null), confirm_close: true },
    }).open();
  });
}

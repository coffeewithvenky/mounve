/** Amounts are paise, as the API sends them. */
export type ShippingMethod = "STANDARD" | "EXPRESS";

export type Quote = {
  subtotal: number;
  freeShippingThreshold: number;
  options: { method: ShippingMethod; days: string; shipping: number; gst: number; total: number }[];
};

export type CheckoutDetails = {
  name: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
};

export type StartResult =
  | { kind: "pay"; orderToken: string; razorpayOrderId: string; razorpayKeyId: string; amount: number; currency: string }
  /** An earlier payment for this bag went through after all. */
  | { kind: "paid"; orderToken: string }
  | { kind: "error"; message: string; quote?: Quote };

/** What Razorpay hands the browser after a payment. The API checks the signature. */
export type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

export type PlacedOrder = {
  orderNumber: string;
  createdAt: string;
  status: "PENDING" | "CONFIRMED" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED" | "REFUNDED";
  paymentStatus: "PENDING" | "PAID" | "FAILED" | "REFUNDED";
  contact: { name: string; email: string; phone: string };
  address: { name: string; phone: string; line1: string; line2: string | null; city: string; state: string; postalCode: string };
  shippingMethod: ShippingMethod;
  trackingNumber: string | null;
  items: { productName: string; size: string; color: string; quantity: number; unitPrice: number; lineTotal: number }[];
  subtotal: number;
  shipping: number;
  gst: number;
  total: number;
  refunded: number;
};

export const SHIPPING_LABEL: Record<ShippingMethod, string> = { STANDARD: "Standard delivery", EXPRESS: "Express delivery" };

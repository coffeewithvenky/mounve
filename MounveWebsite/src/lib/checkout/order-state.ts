import type { PlacedOrder } from "./types";

export type OrderView = { title: string; text: string; waiting: boolean };

/** What the order page says. "Paid" comes only from the API, never from the browser's return. */
export function describeOrder(order: Pick<PlacedOrder, "status" | "paymentStatus" | "contact">): OrderView {
  const { status, paymentStatus, contact } = order;
  const paid = paymentStatus === "PAID" || paymentStatus === "REFUNDED";
  if (status === "PENDING") {
    return {
      title: "Confirming your payment",
      text: `This usually takes a few seconds, but can take longer with some banks. We'll email ${contact.email} as soon as it's confirmed, so you can close this page. Please don't pay again.`,
      waiting: true,
    };
  }
  if (status === "REFUNDED" || paymentStatus === "REFUNDED") {
    return { title: "Your order was refunded", text: "The money is on its way back to your original payment method. Your bank may take a few days to show it.", waiting: false };
  }
  if (status === "CANCELLED") {
    return paid
      ? { title: "Your order was cancelled", text: "You'll get your money back to your original payment method.", waiting: false }
      : { title: "This order was cancelled", text: "We didn't receive a payment for it. If money has left your account, please contact us with your order number.", waiting: false };
  }
  if (status === "SHIPPED") return { title: "Your order is on its way", text: `We're emailing the delivery details to ${contact.email}.`, waiting: false };
  if (status === "DELIVERED") return { title: "Your order was delivered", text: "We hope you love it.", waiting: false };
  return { title: "Thank you for your order", text: `We've received your payment and are emailing your confirmation to ${contact.email}. We'll write again when it ships.`, waiting: false };
}

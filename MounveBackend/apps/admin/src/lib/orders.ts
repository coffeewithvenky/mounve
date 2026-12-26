import { toPaise, toRupees, type OrderStatus } from "@mounve/shared";
import type { Order, OrderDetail } from "./types";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "Awaiting payment",
  PROCESSING: "To ship",
  CONFIRMED: "To ship",
  SHIPPED: "Shipped",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

/** The order list's filters, in the order staff need them. */
export const QUEUES = [
  { key: "to-ship", label: "To ship", query: "status=PROCESSING,CONFIRMED" },
  { key: "refunds", label: "Refund needed", query: "refundNeeded=true" },
  { key: "shipped", label: "Shipped", query: "status=SHIPPED" },
  { key: "delivered", label: "Delivered", query: "status=DELIVERED" },
  { key: "unpaid", label: "Awaiting payment", query: "status=PENDING" },
  { key: "closed", label: "Cancelled and refunded", query: "status=CANCELLED,REFUNDED" },
  { key: "all", label: "All", query: "" },
] as const;

/** Rupees not yet refunded. A pending refund counts as spent, as it does in the API. */
export function refundable(order: OrderDetail): number {
  const used = order.refunds.filter((r) => r.status !== "FAILED").reduce((sum, r) => sum + toPaise(r.amount), 0);
  return toRupees(Math.max(0, toPaise(order.total) - used));
}

const undispatched = (order: Order) => order.status === "PROCESSING" || order.status === "CONFIRMED";

/** What staff may do now. The API enforces the same rules. */
export function actionsFor(order: OrderDetail) {
  const paid = order.paymentStatus === "PAID" && order.status !== "CANCELLED";
  const left = refundable(order);
  return {
    ship: undispatched(order) && !order.refundNeeded && left > 0,
    deliver: order.status === "SHIPPED",
    undoShip: order.status === "SHIPPED",
    undoDeliver: order.status === "DELIVERED",
    editTracking: order.status === "SHIPPED" || order.status === "DELIVERED",
    cancel: order.status === "PENDING" || (undispatched(order) && left > 0),
    refund: Boolean(order.razorpayPaymentId) && order.paymentStatus === "PAID" && left > 0,
    resolve: order.refundNeeded,
    resend: paid,
  };
}

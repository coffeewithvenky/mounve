"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { SHIPPING_RATES } from "@mounve/shared";
import { CancelDialog, RefundDialog, ResolveDialog, ShipDialog, TrackingDialog } from "@/components/OrderDialogs";
import { OrderStatusLabel } from "@/components/OrderTable";
import { LoadState, Notice, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { dateTime, rupees } from "@/lib/format";
import { useAction, useLoad } from "@/lib/hooks";
import { actionsFor } from "@/lib/orders";
import type { Data, OrderDetail } from "@/lib/types";

type DialogName = "ship" | "tracking" | "cancel" | "refund" | "resolve";
const REFUND_STATUS = { PENDING: "On its way", PROCESSED: "Refunded", FAILED: "Failed" } as const;
const PAYMENT_STATUS = { PENDING: "Not paid", FAILED: "Not paid", PAID: "Paid", REFUNDED: "Refunded" } as const;

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { body, error, loading, reload } = useLoad<Data<OrderDetail>>(`/admin/orders/${encodeURIComponent(id)}`);
  const [dialog, setDialog] = useState<DialogName>();
  const action = useAction();
  if (!body) return <LoadState error={error} reload={reload} waiting={loading} />;

  const order = body.data;
  const can = actionsFor(order);
  const address = order.shippingAddress;
  const close = () => setDialog(undefined);
  const dialogProps = {
    order,
    onClose: close,
    onChanged: reload,
    onDone: (message: string) => {
      close();
      toast(message);
      reload();
    },
  };
  const change = (work: () => Promise<unknown>, message: string) =>
    action.run(async () => {
      try {
        await work();
        toast(message);
      } finally {
        reload();
      }
    });
  const setStatus = (status: string, message: string) => change(() => api.patch(`/admin/orders/${order.id}/status`, { status }), message);

  return (
    <div className={loading ? "refreshing" : undefined} aria-busy={loading}>
      <p>
        <Link href="/orders">All orders</Link>
      </p>
      <div className="title-row">
        <h1>{order.orderNumber}</h1>
        <OrderStatusLabel order={order} />
      </div>
      <p className="muted">Placed {dateTime(order.createdAt)}</p>

      <LoadState error={error} reload={reload} waiting={false} />
      {order.refundNeeded && (
        <Notice tone="warning">
          <span>
            {order.paymentIssue
              ? `${order.paymentIssue}. Refund this payment in the Razorpay dashboard, then mark it as dealt with.`
              : "The customer is owed a refund for this order. It can't be shipped."}
          </span>
        </Notice>
      )}
      {action.error && <Notice tone="error">{action.error}</Notice>}

      <div className="actions">
        {can.ship && (
          <button type="button" className="btn btn-primary" onClick={() => setDialog("ship")}>
            Mark as shipped
          </button>
        )}
        {can.deliver && (
          <button type="button" className="btn btn-primary" disabled={action.busy} onClick={() => setStatus("DELIVERED", "Marked as delivered")}>
            Mark as delivered
          </button>
        )}
        {can.refund && (
          <button type="button" className="btn" onClick={() => setDialog("refund")}>
            Refund
          </button>
        )}
        {can.resolve && (
          <button type="button" className="btn" onClick={() => setDialog("resolve")}>
            Mark as dealt with
          </button>
        )}
        {can.resend && (
          <button
            type="button"
            className="btn"
            disabled={action.busy}
            onClick={() => change(() => api.post(`/admin/orders/${order.id}/resend-confirmation`), "Confirmation sent again")}
          >
            Send confirmation again
          </button>
        )}
        {can.undoShip && (
          <button type="button" className="btn" disabled={action.busy} onClick={() => setStatus("PROCESSING", "Moved back to To ship")}>
            Not shipped after all
          </button>
        )}
        {can.undoDeliver && (
          <button type="button" className="btn" disabled={action.busy} onClick={() => setStatus("SHIPPED", "Moved back to Shipped")}>
            Not delivered after all
          </button>
        )}
        {can.cancel && (
          <button type="button" className="btn btn-danger-quiet" onClick={() => setDialog("cancel")}>
            Cancel order
          </button>
        )}
      </div>

      <div className="columns">
        <section>
          <h2>Items</h2>
          <table>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>
                      {item.color}, {item.size}
                    </strong>
                    <br />
                    <span className="muted">
                      {item.productName}
                      {item.restockedAt && ", back in stock"}
                    </span>
                  </td>
                  <td className="num">× {item.quantity}</td>
                  <td className="num">{rupees(item.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Subtotal</td>
                <td className="num">{rupees(order.subtotal)}</td>
              </tr>
              <tr>
                <td colSpan={2}>Delivery</td>
                <td className="num">{order.shippingCost ? rupees(order.shippingCost) : "Free"}</td>
              </tr>
              <tr className="total">
                <td colSpan={2}>
                  Total <span className="muted">including GST of {rupees(order.tax)}</span>
                </td>
                <td className="num">{rupees(order.total)}</td>
              </tr>
            </tfoot>
          </table>

          {order.refunds.length > 0 && (
            <>
              <h2>Refunds</h2>
              <table>
                <tbody>
                  {order.refunds.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {dateTime(r.createdAt)}
                        {r.reason && <span className="muted">, {r.reason}</span>}
                      </td>
                      <td>{REFUND_STATUS[r.status]}</td>
                      <td className="num">{rupees(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>

        <section>
          <h2>Delivery</h2>
          <address>
            {[address.name, address.line1, address.line2, `${address.city}, ${address.state} ${address.postalCode}`]
              .filter(Boolean)
              .map((line, i) => (
                <span key={i}>{line}</span>
              ))}
          </address>
          <dl className="facts">
            <dt>Method</dt>
            <dd>{SHIPPING_RATES[order.shippingMethod as keyof typeof SHIPPING_RATES]?.label ?? order.shippingMethod}</dd>
            <dt>Tracking</dt>
            <dd>
              {order.trackingNumber ?? "None yet"}{" "}
              {can.editTracking && (
                <button type="button" className="btn btn-quiet" onClick={() => setDialog("tracking")}>
                  {order.trackingNumber ? "Change" : "Add"}
                </button>
              )}
            </dd>
          </dl>
          <h2>Customer</h2>
          <dl className="facts">
            <dt>Name</dt>
            <dd>{order.contactName}</dd>
            <dt>Email</dt>
            <dd>
              <a href={`mailto:${order.contactEmail}`}>{order.contactEmail}</a>
            </dd>
            <dt>Phone</dt>
            <dd>
              <a href={`tel:${order.contactPhone.replace(/[^\d+]/g, "")}`}>{order.contactPhone}</a>
            </dd>
            <dt>Payment</dt>
            <dd>
              {PAYMENT_STATUS[order.paymentStatus]}
              {order.razorpayPaymentId && <span className="muted break"> {order.razorpayPaymentId}</span>}
            </dd>
          </dl>
        </section>
      </div>

      {dialog === "ship" && <ShipDialog {...dialogProps} />}
      {dialog === "tracking" && <TrackingDialog {...dialogProps} />}
      {dialog === "cancel" && <CancelDialog {...dialogProps} />}
      {dialog === "refund" && <RefundDialog {...dialogProps} />}
      {dialog === "resolve" && <ResolveDialog {...dialogProps} />}
    </div>
  );
}

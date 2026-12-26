"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { parseRupees, rupees } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { refundable } from "@/lib/orders";
import type { OrderDetail } from "@/lib/types";
import { Field, FormDialog, Notice } from "./ui";

interface Props {
  order: OrderDetail;
  onClose: () => void;
  /** Succeeded: close, say so and reload. */
  onDone: (message: string) => void;
  /** Failed, but the order may have changed: reload behind the open dialog. */
  onChanged: () => void;
}

/** Reloads after a failure too, because money or stock may have moved before it. */
function useOrderAction({ onDone, onChanged }: Props) {
  const { run, ...state } = useAction();
  return {
    ...state,
    submit: (work: () => Promise<string>) =>
      run(async () => {
        try {
          onDone(await work());
        } catch (err) {
          onChanged();
          throw err;
        }
      }),
  };
}

type ShipResult = { shiprocketOutcome: "created" | "partial" | "failed" | "skipped"; pickupScheduled: boolean };

const SHIP_MESSAGE = (r: ShipResult): string => {
  if (r.shiprocketOutcome === "created") {
    return r.pickupScheduled ? "Shipped. Shiprocket has booked the courier and pickup." : "Shipped, but the pickup wasn't booked. Schedule it in Shiprocket.";
  }
  if (r.shiprocketOutcome === "partial") return "Shipped, but no courier was assigned. Finish the booking in Shiprocket, then add the tracking number.";
  if (r.shiprocketOutcome === "failed") return "Marked as shipped, but Shiprocket didn't accept the booking. Arrange a courier, then add the tracking number.";
  return "Marked as shipped. The customer has been emailed.";
};

export function ShipDialog(props: Props) {
  const { order, onClose } = props;
  const [tracking, setTracking] = useState(order.trackingNumber ?? "");
  const { submit, busy, error } = useOrderAction(props);
  return (
    <FormDialog
      title="Mark as shipped"
      submitLabel="Mark as shipped"
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() =>
        submit(async () => {
          const body = { status: "SHIPPED", ...(tracking.trim() ? { trackingNumber: tracking } : {}) };
          return SHIP_MESSAGE(await api.patch<ShipResult>(`/admin/orders/${order.id}/status`, body));
        })
      }
    >
      <p>{order.contactName} will get an email saying the order is on its way.</p>
      <Field label="Tracking number" hint="Leave this empty to book through Shiprocket if it's set up, or to add the number later.">
        {(id, hintId) => <input id={id} aria-describedby={hintId} maxLength={100} value={tracking} onChange={(e) => setTracking(e.target.value)} />}
      </Field>
    </FormDialog>
  );
}

export function TrackingDialog(props: Props) {
  const { order, onClose } = props;
  const [tracking, setTracking] = useState(order.trackingNumber ?? "");
  const { submit, busy, error } = useOrderAction(props);
  return (
    <FormDialog
      title="Tracking number"
      submitLabel="Save tracking number"
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() =>
        submit(async () => {
          await api.patch(`/admin/orders/${order.id}/status`, { status: order.status, trackingNumber: tracking });
          return "Tracking number saved";
        })
      }
    >
      <Field label="Tracking number" hint={order.status === "SHIPPED" ? "A new number is emailed to the customer." : undefined}>
        {(id, hintId) => <input id={id} aria-describedby={hintId} maxLength={100} value={tracking} onChange={(e) => setTracking(e.target.value)} />}
      </Field>
    </FormDialog>
  );
}

function ReasonField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Reason (optional)" hint="Only staff see this.">
      {(id, hintId) => <input id={id} aria-describedby={hintId} maxLength={500} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

export function CancelDialog(props: Props) {
  const { order, onClose } = props;
  const paid = order.status !== "PENDING";
  const [restock, setRestock] = useState<boolean>();
  const [reason, setReason] = useState("");
  const { submit, busy, error } = useOrderAction(props);
  return (
    <FormDialog
      title={`Cancel ${order.orderNumber}?`}
      submitLabel={paid ? `Cancel and refund ${rupees(refundable(order))}` : "Cancel order"}
      danger
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() =>
        submit(async () => {
          if (paid && restock === undefined) throw new Error("Choose whether the items go back into stock.");
          const body = { reason: reason || undefined, ...(paid ? { confirmRefund: true, restock } : {}) };
          const { refundError } = await api.post<{ refundError?: string }>(`/admin/orders/${order.id}/cancel`, body);
          return refundError ? `Order cancelled, but the refund needs attention: ${refundError}` : paid ? "Order cancelled and refund sent" : "Order cancelled";
        })
      }
    >
      {paid ? (
        <>
          <p>
            {rupees(refundable(order))} goes back to {order.contactName}, who will be emailed. This can&apos;t be undone.
          </p>
          <fieldset>
            <legend>Do the items go back into stock?</legend>
            <label className="choice">
              <input type="radio" name="restock" required checked={restock === true} onChange={() => setRestock(true)} />
              Yes, they can be sold again
            </label>
            <label className="choice">
              <input type="radio" name="restock" required checked={restock === false} onChange={() => setRestock(false)} />
              No
            </label>
          </fieldset>
        </>
      ) : (
        <p>Nobody has paid for this order. Its items go back into stock. We check with Razorpay first, in case a payment has just arrived.</p>
      )}
      <ReasonField value={reason} onChange={setReason} />
    </FormDialog>
  );
}

export function RefundDialog(props: Props) {
  const { order, onClose } = props;
  const left = refundable(order);
  const [amount, setAmount] = useState(String(left));
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState<string[]>([]);
  const { submit, busy, error } = useOrderAction(props);
  const parsed = parseRupees(amount);
  const undispatched = order.status === "PROCESSING" || order.status === "CONFIRMED";
  return (
    <FormDialog
      title="Refund"
      submitLabel={parsed ? `Refund ${rupees(parsed)}` : "Refund"}
      danger
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() =>
        submit(async () => {
          if (!parsed) throw new Error("Enter an amount in rupees, such as 499 or 499.50.");
          if (parsed > left) throw new Error(`You can refund up to ${rupees(left)}.`);
          await api.post(`/admin/orders/${order.id}/refund`, { amount: parsed, reason: reason || undefined, restockItemIds: restock });
          return `Refund of ${rupees(parsed)} sent`;
        })
      }
    >
      <Field label="Amount in rupees" hint={`Up to ${rupees(left)}. It goes back to the customer's original payment method.`}>
        {(id, hintId) => <input id={id} aria-describedby={hintId} inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      {undispatched && parsed === left && <Notice>Refunding everything means this order can&apos;t be shipped. To call it off, use Cancel order instead.</Notice>}
      <fieldset>
        <legend>Which items go back into stock?</legend>
        <p className="hint">Leave unticked anything the customer is keeping or that can&apos;t be sold again.</p>
        {order.items.map((item) => (
          <label className="choice" key={item.id}>
            <input
              type="checkbox"
              disabled={Boolean(item.restockedAt)}
              checked={Boolean(item.restockedAt) || restock.includes(item.id)}
              onChange={(e) => setRestock((ids) => (e.target.checked ? [...ids, item.id] : ids.filter((x) => x !== item.id)))}
            />
            {item.productName}, {item.color}, {item.size} × {item.quantity}
            {item.restockedAt && " (already back)"}
          </label>
        ))}
      </fieldset>
      <ReasonField value={reason} onChange={setReason} />
    </FormDialog>
  );
}

export function ResolveDialog(props: Props) {
  const { order, onClose } = props;
  const [note, setNote] = useState("");
  const { submit, busy, error } = useOrderAction(props);
  return (
    <FormDialog
      title="Mark as dealt with"
      submitLabel="Mark as dealt with"
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() =>
        submit(async () => {
          await api.post(`/admin/orders/${order.id}/resolve-payment`, { note });
          return "Marked as dealt with";
        })
      }
    >
      <p>Do this only after the money has gone back through the Razorpay dashboard. It doesn&apos;t send a refund.</p>
      <Field label="What was done?" hint="For example, the refund ID from Razorpay.">
        {(id, hintId) => <input id={id} aria-describedby={hintId} required minLength={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
      </Field>
    </FormDialog>
  );
}

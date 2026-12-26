import { formatMoney, fromMinor } from "@/lib/money";

export const paise = (amount: number) => formatMoney(fromMinor(amount, "INR"));

export function Totals({ subtotal, shipping, gst, total }: { subtotal: number; shipping: number; gst: number; total: number }) {
  return (
    <div className="summary">
      <div className="summary__row">
        <span>Subtotal</span>
        <span>{paise(subtotal)}</span>
      </div>
      <div className="summary__row">
        <span>Delivery</span>
        <span>{shipping ? paise(shipping) : "Free"}</span>
      </div>
      <div className="summary__row summary__row--total">
        <span>Total</span>
        <span>{paise(total)}</span>
      </div>
      <p className="small muted">Includes GST of {paise(gst)}</p>
    </div>
  );
}

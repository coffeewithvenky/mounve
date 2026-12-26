"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { Img } from "@/components/Img";
import { getQuote, reportPayment, startCheckout } from "@/lib/checkout/actions";
import { checkDetails, EMPTY_DETAILS, STATES, type DetailErrors } from "@/lib/checkout/details";
import { loadRazorpay, takePayment } from "@/lib/checkout/razorpay";
import { SHIPPING_LABEL, type CheckoutDetails, type Quote, type ShippingMethod } from "@/lib/checkout/types";
import { formatMoney } from "@/lib/money";
import { paise, Totals } from "./Totals";

type Stage = "form" | "starting" | "paying" | "finishing";

export function CheckoutView() {
  const router = useRouter();
  const { cart, loading, error: cartError, refresh } = useCart();
  const [quote, setQuote] = useState<Quote | null>();
  const [method, setMethod] = useState<ShippingMethod>("STANDARD");
  const [details, setDetails] = useState<CheckoutDetails>(EMPTY_DETAILS);
  const [errors, setErrors] = useState<DetailErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("form");
  const attempt = useRef<string>(undefined);
  const form = useRef<HTMLFormElement>(null);

  // Priced again whenever the bag changes, for example in the drawer.
  const bagKey = cart ? `${cart.subtotal.amount}:${cart.totalQuantity}` : null;
  useEffect(() => {
    if (!bagKey) return;
    let current = true;
    getQuote().then(
      (next) => current && setQuote(next),
      () => current && setQuote(null),
    );
    return () => {
      current = false;
    };
  }, [bagKey]);

  useEffect(() => {
    // Ready before Pay is pressed. A failure is reported then, not now.
    loadRazorpay().catch(() => {});
  }, []);

  const lines = cart?.lines ?? [];
  if (stage === "form" && !loading && !lines.length) {
    return (
      <div className="container cart-page">
        <header className="page-head">
          <h1>Checkout</h1>
        </header>
        <div className="empty">
          <p>{cartError ?? "Your bag is empty."}</p>
          <Link href="/collections/all" className="btn">
            Shop MOVE
          </Link>
        </div>
      </div>
    );
  }

  const option = quote?.options.find((o) => o.method === method);
  const soldOut = lines.some((line) => !line.available);
  const busy = stage !== "form";

  const goToOrder = (orderToken: string) => {
    setStage("finishing");
    router.push(`/order/${orderToken}`);
  };

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !option) return;
    setMessage(null);
    const found = checkDetails(details);
    setErrors(found);
    const first = Object.keys(EMPTY_DETAILS).find((field) => found[field as keyof CheckoutDetails]);
    if (first) {
      (form.current?.elements.namedItem(first) as HTMLElement | null)?.focus();
      return;
    }

    setStage("starting");
    try {
      // Checked first, so stock isn't held for a payment window that can't open.
      await loadRazorpay();
      attempt.current ??= crypto.randomUUID();
      const result = await startCheckout(details, method, option.total, attempt.current);
      if (result.kind === "paid") return goToOrder(result.orderToken);
      if (result.kind === "error") {
        if (result.quote) setQuote(result.quote);
        setMessage(result.message);
        setStage("form");
        void refresh();
        return;
      }
      setStage("paying");
      const payment = await takePayment(result, details);
      if (!payment) {
        setMessage("Payment wasn't completed. Your bag is saved, so you can try again when you're ready.");
        setStage("form");
        return;
      }
      setStage("finishing");
      // Whatever happens here, the order page shows what Razorpay really recorded.
      await reportPayment(payment).catch(() => {});
      goToOrder(result.orderToken);
    } catch {
      setMessage("We couldn't open the payment window. You haven't been charged. Check your connection and try again.");
      setStage("form");
    }
  }

  const field = (name: keyof CheckoutDetails, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label htmlFor={`co-${name}`}>{label}</label>
      <input
        id={`co-${name}`}
        name={name}
        className="input"
        value={details[name]}
        onChange={(e) => {
          setDetails({ ...details, [name]: e.target.value });
          if (errors[name]) setErrors({ ...errors, [name]: undefined });
        }}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={errors[name] ? `co-${name}-error` : undefined}
        {...props}
      />
      {errors[name] && (
        <p id={`co-${name}-error`} className="status--error small">
          {errors[name]}
        </p>
      )}
    </div>
  );

  return (
    <div className="container cart-page">
      <header className="page-head">
        <h1>Checkout</h1>
      </header>
      <form ref={form} className="cart-page__grid" onSubmit={pay} noValidate>
        <fieldset className="checkout" disabled={busy}>
          <section aria-labelledby="co-contact">
            <h2 id="co-contact">Contact</h2>
            {field("name", "Full name", { autoComplete: "name" })}
            {field("email", "Email", { type: "email", autoComplete: "email", inputMode: "email" })}
            {field("phone", "Phone", { type: "tel", autoComplete: "tel", inputMode: "tel" })}
          </section>
          <section aria-labelledby="co-address">
            <h2 id="co-address">Delivery address</h2>
            {field("line1", "House number and street", { autoComplete: "address-line1" })}
            {field("line2", "Area or landmark (optional)", { autoComplete: "address-line2" })}
            <div className="checkout__pair">
              {field("city", "Town or city", { autoComplete: "address-level2" })}
              {field("postalCode", "PIN code", { autoComplete: "postal-code", inputMode: "numeric", maxLength: 6 })}
            </div>
            <div className="field">
              <label htmlFor="co-state">State</label>
              <select
                id="co-state"
                name="state"
                className="input"
                autoComplete="address-level1"
                value={details.state}
                onChange={(e) => {
                  setDetails({ ...details, state: e.target.value });
                  setErrors({ ...errors, state: undefined });
                }}
                aria-invalid={errors.state ? true : undefined}
                aria-describedby={errors.state ? "co-state-error" : undefined}
              >
                <option value="" disabled>
                  Choose your state
                </option>
                {STATES.map((state) => (
                  <option key={state}>{state}</option>
                ))}
              </select>
              {errors.state && (
                <p id="co-state-error" className="status--error small">
                  {errors.state}
                </p>
              )}
            </div>
          </section>
          <section aria-labelledby="co-delivery">
            <h2 id="co-delivery">Delivery</h2>
            {quote?.options.map((o) => (
              <label key={o.method} className="checkout__option">
                <input type="radio" name="shipping" checked={o.method === method} onChange={() => setMethod(o.method)} />
                <span>
                  {SHIPPING_LABEL[o.method]}
                  <span className="small muted">Usually {o.days} days</span>
                </span>
                <span>{o.shipping ? paise(o.shipping) : "Free"}</span>
              </label>
            ))}
            {quote && quote.subtotal < quote.freeShippingThreshold && (
              <p className="small muted">Delivery is free when you spend {paise(quote.freeShippingThreshold)} or more.</p>
            )}
          </section>
        </fieldset>

        <aside className="panel checkout__summary" aria-label="Order summary">
          <ul className="checkout__lines" role="list">
            {lines.map((line) => (
              <li key={line.id}>
                {line.merchandise.image && <Img src={line.merchandise.image.url} alt="" width={112} height={150} sizes="56px" />}
                <span>
                  {line.merchandise.productTitle}
                  <span className="small muted">{line.merchandise.selectedOptions.map((o) => o.value).join(", ")}</span>
                  <span className="small muted">Quantity {line.quantity}</span>
                  {!line.available && <span className="small status--error">Sold out in this quantity</span>}
                </span>
                <span>{formatMoney(line.cost)}</span>
              </li>
            ))}
          </ul>
          <Link href="/cart" className="textlink">
            Edit bag
          </Link>
          {option && quote ? (
            <Totals subtotal={quote.subtotal} shipping={option.shipping} gst={option.gst} total={option.total} />
          ) : (
            <p className="muted" role="status">
              {quote === null ? "We couldn't work out the total. Please refresh the page." : "Working out the total…"}
            </p>
          )}
          {message && (
            <p className="status--error" role="alert">
              {message}
            </p>
          )}
          <button type="submit" className="btn btn--block" disabled={busy || !option || soldOut}>
            {stage === "starting" ? "One moment…" : stage === "paying" ? "Waiting for payment…" : stage === "finishing" ? "Confirming…" : option ? `Pay ${paise(option.total)}` : "Pay"}
          </button>
          <p className="small muted">
            You&apos;ll pay securely through Razorpay. By paying you agree to our <Link href="/pages/terms">terms</Link> and{" "}
            <Link href="/pages/shipping-returns">returns policy</Link>.
          </p>
        </aside>
      </form>
    </div>
  );
}

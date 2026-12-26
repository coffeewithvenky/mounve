import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderWatcher } from "@/components/checkout/OrderWatcher";
import { paise, Totals } from "@/components/checkout/Totals";
import { commerce } from "@/lib/commerce";
import { describeOrder } from "@/lib/checkout/order-state";
import { SHIPPING_LABEL, type PlacedOrder } from "@/lib/checkout/types";
import { StoreApiError, storeApi } from "@/lib/store-api";

// The address is the key to the order, so it isn't indexed or passed on to other sites.
export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false }, referrer: "no-referrer", alternates: {} };

async function loadOrder(token: string): Promise<PlacedOrder> {
  if (commerce.mode === "demo") notFound();
  try {
    return (await storeApi<{ data: PlacedOrder }>(`/orders/${encodeURIComponent(token)}`)).data;
  } catch (err) {
    if (err instanceof StoreApiError && err.status === 404) notFound();
    throw err;
  }
}

export default async function OrderPage({ params }: { params: Promise<{ token: string }> }) {
  const order = await loadOrder(decodeURIComponent((await params).token));
  const view = describeOrder(order);
  const { address } = order;
  const placed = new Date(order.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="container cart-page">
      <OrderWatcher waiting={view.waiting} />
      <header className="page-head" aria-live="polite">
        <h1>{view.title}</h1>
        <p className="lede order__lede">{view.text}</p>
      </header>
      <div className="cart-page__grid">
        <section aria-labelledby="order-items">
          <h2 id="order-items" className="order__heading">
            Order {order.orderNumber}
          </h2>
          <p className="small muted">Placed on {placed}</p>
          <ul className="checkout__lines" role="list">
            {order.items.map((item, i) => (
              <li key={i}>
                <span>
                  {item.productName}
                  <span className="small muted">
                    {item.color}, {item.size}
                  </span>
                  <span className="small muted">Quantity {item.quantity}</span>
                </span>
                <span>{paise(item.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <Totals subtotal={order.subtotal} shipping={order.shipping} gst={order.gst} total={order.total} />
          {order.refunded > 0 && <p className="small">Refunded: {paise(order.refunded)}</p>}
        </section>
        <aside className="panel" aria-labelledby="order-delivery">
          <h2 id="order-delivery" className="order__heading">
            {SHIPPING_LABEL[order.shippingMethod] ?? "Delivery"}
          </h2>
          <address className="order__address">
            {[address.name, address.line1, address.line2, `${address.city}, ${address.state} ${address.postalCode}`, address.phone]
              .filter(Boolean)
              .map((line, i) => (
                <span key={i}>{line}</span>
              ))}
          </address>
          {order.trackingNumber && <p>Tracking number: {order.trackingNumber}</p>}
          <p className="small muted">
            Something not right? <Link href="/contact">Contact us</Link> with your order number.
          </p>
        </aside>
      </div>
    </div>
  );
}

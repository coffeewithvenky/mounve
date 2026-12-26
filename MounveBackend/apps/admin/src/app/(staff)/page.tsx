"use client";

import Link from "next/link";
import { OrderTable } from "@/components/OrderTable";
import { LoadState, Swatch } from "@/components/ui";
import { count, plural, rupees } from "@/lib/format";
import { useLoad } from "@/lib/hooks";
import type { Dashboard, Data } from "@/lib/types";

export default function HomePage() {
  const { body, error, loading, reload } = useLoad<Data<Dashboard>>("/admin/dashboard");
  if (!body) return <LoadState error={error} reload={reload} waiting={loading} />;
  const { toShip, refundNeeded, lowStock, today, month, avgOrderValue, trends, recentOrders } = body.data;

  return (
    <>
      <LoadState error={error} reload={reload} waiting={false} />
      <h1>{toShip || refundNeeded ? "To do" : "Nothing waiting"}</h1>
      <div className="tasks">
        <Link href="/orders?queue=to-ship" className={toShip ? "task" : "task task-clear"}>
          <strong>{count(toShip)}</strong>
          <span>{toShip === 1 ? "order to ship" : "orders to ship"}</span>
        </Link>
        <Link href="/orders?queue=refunds" className={refundNeeded ? "task task-alert" : "task task-clear"}>
          <strong>{count(refundNeeded)}</strong>
          <span>{refundNeeded === 1 ? "payment to refund" : "payments to refund"}</span>
        </Link>
      </div>

      <section>
        <h2>Running low</h2>
        {lowStock.length ? (
          <ul className="low-stock">
            {lowStock.map((v) => (
              <li key={v.id}>
                <Link href={`/products/${v.product.id}`}>
                  <Swatch hex={v.colorHex} />
                  <span>
                    {v.product.name}, {v.color}, {v.size}
                  </span>
                  <strong>{v.stock ? `${v.stock} left` : "Sold out"}</strong>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Every size and colour has more than 3 in stock.</p>
        )}
      </section>

      <section>
        <h2>This month</h2>
        <dl className="figures">
          <div>
            <dt>Sales</dt>
            <dd>{rupees(month.revenue)}</dd>
            {trends.revenue !== null && (
              <dd className="hint">
                {trends.revenue >= 0 ? "Up" : "Down"} {Math.abs(trends.revenue)}% on all of last month
              </dd>
            )}
          </div>
          <div>
            <dt>Paid orders</dt>
            <dd>{count(month.orders)}</dd>
            <dd className="hint">{plural(today.orders, "order")} today</dd>
          </div>
          <div>
            <dt>Average order</dt>
            <dd>{rupees(Math.round(avgOrderValue))}</dd>
          </div>
        </dl>
      </section>

      <section>
        <h2>Latest orders</h2>
        {recentOrders.length ? <OrderTable orders={recentOrders} /> : <p className="muted">No orders yet. New orders appear here as shoppers check out.</p>}
      </section>
    </>
  );
}

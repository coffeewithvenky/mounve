"use client";

import { useState } from "react";
import { SalesChart } from "@/components/SalesChart";
import { LoadState } from "@/components/ui";
import { count, rupees } from "@/lib/format";
import { useLoad } from "@/lib/hooks";
import type { Data, Sales } from "@/lib/types";

const RANGES = [7, 30, 90] as const;

export default function SalesPage() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const { body, error, loading, reload } = useLoad<Data<Sales>>(`/admin/analytics?days=${days}`);
  const sales = body?.data;
  return (
    <>
      <h1>Sales</h1>
      <p className="muted">Paid orders, by the day they were placed. Cancelled and fully refunded orders are left out; part refunds aren&apos;t deducted.</p>
      <div className="tabs" role="group" aria-label="Period">
        {RANGES.map((range) => (
          <button key={range} type="button" aria-pressed={range === days} onClick={() => setDays(range)}>
            Last {range} days
          </button>
        ))}
      </div>
      <LoadState error={error} reload={reload} waiting={!sales} />
      {sales && (
        <div className={loading ? "refreshing" : undefined} aria-busy={loading}>
          <dl className="figures">
            <div>
              <dt>Sales</dt>
              <dd>{rupees(sales.totalRevenue)}</dd>
              {sales.revenueChangePct !== null && (
                <dd className="hint">
                  {sales.revenueChangePct >= 0 ? "Up" : "Down"} {Math.abs(sales.revenueChangePct)}% on the {days} days before
                </dd>
              )}
            </div>
            <div>
              <dt>Paid orders</dt>
              <dd>{count(sales.totalOrders)}</dd>
            </div>
            <div>
              <dt>Average order</dt>
              <dd>{rupees(Math.round(sales.avgOrderValue))}</dd>
            </div>
          </dl>
          <section>
            <h2>Sales by day</h2>
            <SalesChart points={sales.revenueTrend} />
          </section>
          {sales.topProducts.length > 0 && (
            <section>
              <h2>Best sellers</h2>
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="num">Sold</th>
                    <th className="num">Sales</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.topProducts.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td className="num">{count(p.unitsSold)}</td>
                      <td className="num">{rupees(p.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>
      )}
    </>
  );
}

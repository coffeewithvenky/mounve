"use client";

import { useState } from "react";
import { day, plural, rupees } from "@/lib/format";
import type { Sales } from "@/lib/types";

type Point = Sales["revenueTrend"][number];

const compact = (n: number) => (n >= 10000 ? `₹${(n / 1000).toLocaleString("en-IN")}K` : rupees(n));

/** Rounds up to a tidy number that halves cleanly. */
function ceiling(max: number): number {
  const power = 10 ** Math.floor(Math.log10(max));
  return ([1, 2, 4, 6, 8, 10].find((step) => step * power >= max) ?? 10) * power;
}

/** Sales per day. One series, so no legend: the heading names it. Every value is also in the table. */
export function SalesChart({ points }: { points: Point[] }) {
  const [active, setActive] = useState<number>();
  const max = Math.max(...points.map((p) => p.revenue));
  if (max <= 0) return <p className="empty">No sales in this period.</p>;

  const top = ceiling(max);
  const labelEvery = Math.ceil(points.length / 7);
  const point = active === undefined ? undefined : points[active];
  const move = (step: number) => setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length) + step)));

  return (
    <figure className="chart">
      <div className="chart-body">
        <div className="chart-axis" aria-hidden="true">
          {[top, top / 2, 0].map((tick) => (
            <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>
              {compact(tick)}
            </span>
          ))}
        </div>
        <div
          className="chart-plot"
          role="slider"
          tabIndex={0}
          aria-label="Sales by day"
          aria-valuemin={1}
          aria-valuemax={points.length}
          aria-valuenow={(active ?? points.length - 1) + 1}
          aria-valuetext={point ? `${day(point.date)}: ${rupees(point.revenue)}, ${plural(point.orders, "order")}` : "Use the arrow keys to read each day"}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") move(-1);
            else if (e.key === "ArrowRight") move(1);
            else if (e.key === "Escape") setActive(undefined);
            else return;
            e.preventDefault();
          }}
          onBlur={() => setActive(undefined)}
          onPointerLeave={() => setActive(undefined)}
        >
          {points.map((p, i) => (
            <div key={p.date} className={i === active ? "chart-slot active" : "chart-slot"} onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
              <div className="chart-bar" style={{ height: `${(p.revenue / top) * 100}%` }} />
              {i % labelEvery === 0 && <span className="chart-label">{day(p.date)}</span>}
            </div>
          ))}
          {point && active !== undefined && (
            <div
              className="chart-tip"
              style={active < points.length / 2 ? { left: `${((active + 1) / points.length) * 100}%` } : { right: `${(1 - active / points.length) * 100}%` }}
            >
              <strong>{rupees(point.revenue)}</strong>
              <span>
                {day(point.date)}, {plural(point.orders, "order")}
              </span>
            </div>
          )}
        </div>
      </div>
      <details>
        <summary>Show as a table</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Day</th>
                <th className="num">Orders</th>
                <th className="num">Sales</th>
              </tr>
            </thead>
            <tbody>
              {points
                .filter((p) => p.orders > 0)
                .reverse()
                .map((p) => (
                  <tr key={p.date}>
                    <td>{day(p.date)}</td>
                    <td className="num">{p.orders}</td>
                    <td className="num">{rupees(p.revenue)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Days without sales are left out.</p>
      </details>
    </figure>
  );
}

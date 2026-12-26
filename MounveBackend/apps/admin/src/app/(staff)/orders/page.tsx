"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { OrderTable } from "@/components/OrderTable";
import { LoadState } from "@/components/ui";
import { plural } from "@/lib/format";
import { useLoad } from "@/lib/hooks";
import { QUEUES } from "@/lib/orders";
import type { Order, Page } from "@/lib/types";

function Orders() {
  const router = useRouter();
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  // A search looks through every order unless a list is chosen.
  const queue = QUEUES.find((item) => item.key === params.get("queue")) ?? QUEUES.find((item) => item.key === (q ? "all" : "to-ship"))!;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [text, setText] = useState(q);

  const href = (change: { queue?: string; q?: string; page?: number }) => {
    const next = new URLSearchParams({ queue: change.queue ?? queue.key });
    const search = change.q ?? q;
    if (search) next.set("q", search);
    if (change.page && change.page > 1) next.set("page", String(change.page));
    return `/orders?${next}`;
  };

  const query = [queue.query, q && `q=${encodeURIComponent(q)}`, `page=${page}`].filter(Boolean).join("&");
  const { body, error, loading, reload } = useLoad<Page<Order>>(`/admin/orders?${query}`);

  return (
    <>
      <h1>Orders</h1>
      <nav className="tabs" aria-label="Order lists">
        {QUEUES.map((item) => (
          <Link key={item.key} href={href({ queue: item.key })} aria-current={item.key === queue.key ? "page" : undefined}>
            {item.label}
          </Link>
        ))}
      </nav>
      <form
        className="search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(text.trim() ? href({ queue: "all", q: text.trim() }) : href({ q: "" }));
        }}
      >
        <input type="search" aria-label="Search orders" placeholder="Order number, name, email, phone or tracking" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn">
          Search
        </button>
      </form>
      <LoadState error={error} reload={reload} waiting={!body} />
      {body && (
        <div className={loading ? "refreshing" : undefined} aria-busy={loading}>
          {body.data.length ? (
            <>
              <p className="muted">
                {plural(body.total, "order")}
                {q && ` matching “${q}”`}
              </p>
              <OrderTable orders={body.data} />
            </>
          ) : (
            <p className="empty">{q ? `No orders match “${q}” in this list.` : "No orders in this list."}</p>
          )}
          {body.totalPages > 1 && (
            <nav className="pager" aria-label="Pages">
              {page > 1 && <Link href={href({ page: page - 1 })}>Newer</Link>}
              <span>
                Page {page} of {body.totalPages}
              </span>
              {page < body.totalPages && <Link href={href({ page: page + 1 })}>Older</Link>}
            </nav>
          )}
        </div>
      )}
    </>
  );
}

export default function OrdersPage() {
  return (
    <Suspense>
      <Orders />
    </Suspense>
  );
}

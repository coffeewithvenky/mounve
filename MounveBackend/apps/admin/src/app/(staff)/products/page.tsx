"use client";

import Link from "next/link";
import { LoadState } from "@/components/ui";
import { count, rupees } from "@/lib/format";
import { useLoad } from "@/lib/hooks";
import type { Page, ProductRow } from "@/lib/types";

export default function ProductsPage() {
  const { body, error, loading, reload } = useLoad<Page<ProductRow>>("/admin/products?limit=100");
  return (
    <>
      <div className="title-row">
        <h1>Products</h1>
        <div className="actions">
          <Link href="/products/categories" className="btn">
            Categories
          </Link>
          <Link href="/products/new" className="btn btn-primary">
            Add product
          </Link>
        </div>
      </div>
      <LoadState error={error} reload={reload} waiting={loading && !body} />
      {body && !body.data.length && <p className="empty">No products yet. Add one to start selling.</p>}
      {body && body.data.length > 0 && (
        <div className="table-wrap">
          <table className="stack">
            <thead>
              <tr>
                <th>Product</th>
                <th>Category</th>
                <th>In the shop</th>
                <th className="num">Price</th>
                <th className="num">In stock</th>
              </tr>
            </thead>
            <tbody>
              {body.data.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/products/${p.id}`} className="row-link">
                      {p.name}
                    </Link>
                  </td>
                  <td>{p.category}</td>
                  <td>{p.isActive ? "Yes" : "Hidden"}</td>
                  <td className="num">
                    {p.compareAtPrice !== null && <s className="muted">{rupees(p.compareAtPrice)}</s>} {rupees(p.price)}
                  </td>
                  <td className="num">{p.stock ? count(p.stock) : "Sold out"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

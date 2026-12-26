import Link from "next/link";
import { dateTime, plural, rupees } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/orders";
import type { Order } from "@/lib/types";

export function OrderStatusLabel({ order }: { order: Pick<Order, "status" | "refundNeeded"> }) {
  return (
    <span className="statuses">
      <span className={`status status-${order.status.toLowerCase()}`}>{STATUS_LABEL[order.status]}</span>
      {order.refundNeeded && <span className="status status-alert">Refund needed</span>}
    </span>
  );
}

export function OrderTable({ orders }: { orders: Order[] }) {
  return (
    <div className="table-wrap">
      <table className="stack">
        <thead>
          <tr>
            <th>Order</th>
            <th>Customer</th>
            <th>Placed</th>
            <th>Items</th>
            <th>Status</th>
            <th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>
                <Link href={`/orders/${order.id}`} className="row-link">
                  {order.orderNumber}
                </Link>
              </td>
              <td>{order.contactName}</td>
              <td>{dateTime(order.createdAt)}</td>
              <td>{plural(order.items.reduce((n, i) => n + i.quantity, 0), "item")}</td>
              <td>
                <OrderStatusLabel order={order} />
              </td>
              <td className="num">{rupees(order.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

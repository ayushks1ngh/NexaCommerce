import Link from "next/link";
import { formatMoney, formatTime } from "@/lib/format";
import { STATUS } from "@/lib/orders/labels";
import type { OrderSummary } from "@/lib/orders/types";

/** `path` is where the orders' own pages are. */
export function OrderTable({ orders, path }: { orders: OrderSummary[]; path: string }) {
  return (
    <div className="mt-6 overflow-x-auto" tabIndex={0} role="region" aria-label="Order table">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border text-muted">
          <tr>
            {["Order", "Status", "Total", "Products", "Placed"].map((name) => (
              <th key={name} scope="col" className="py-2 pr-4 font-medium">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} className="border-b border-border">
              <td className="py-3 pr-4 whitespace-nowrap">
                <Link href={`${path}/${order.id}`} className="underline underline-offset-4">
                  {order.reference}
                </Link>
              </td>
              <td className="py-3 pr-4 whitespace-nowrap">{STATUS[order.status]}</td>
              <td className="py-3 pr-4 tabular-nums">{formatMoney(order.total)}</td>
              <td className="py-3 pr-4 tabular-nums">{order.itemCount}</td>
              <td className="py-3 whitespace-nowrap">{formatTime(order.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

import { formatMoney } from "@/lib/format";
import type { OrderItem, Sums } from "@/lib/orders/types";

/** What was bought, or is about to be, and what it costs. */
export function OrderLines({ items, subtotal, shipping, total }: Sums & { items: OrderItem[] }) {
  return (
    <>
      <ul role="list" className="divide-y divide-border border-y border-border">
        {items.map((item) => (
          <li key={item.productId} className="flex justify-between gap-6 py-3">
            <div className="min-w-0">
              <p className="break-words font-medium">{item.name}</p>
              <p className="text-sm text-muted">
                {item.quantity} × {formatMoney(item.unitPrice)}
              </p>
            </div>
            <p className="tabular-nums">{formatMoney(item.lineTotal)}</p>
          </li>
        ))}
      </ul>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 text-sm tabular-nums">
        <dt>Products</dt>
        <dd className="text-right">{formatMoney(subtotal)}</dd>
        <dt>Shipping</dt>
        <dd className="text-right">{Number(shipping.amount) === 0 ? "Free" : formatMoney(shipping)}</dd>
        <dt className="text-xl font-semibold">Total</dt>
        <dd className="text-right text-xl font-semibold">{formatMoney(total)}</dd>
      </dl>
    </>
  );
}

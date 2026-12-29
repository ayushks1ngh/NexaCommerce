import { randomUUID } from "node:crypto";
import Link from "next/link";
import { formatTime } from "@/lib/format";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { getStock, type Stock } from "@/lib/stock/client";
import { reasonName } from "@/lib/stock/reasons";
import { Unavailable } from "../../_unavailable";
import { changeStock } from "../stock-actions";
import { StockForm } from "./stock-form";

export async function StockSection({ productId }: { productId: string }) {
  const result = hasAccounts() ? await unlessDown(() => getStock(productId)) : null;
  return (
    <section aria-labelledby="stock-heading" className="mt-12 border-t border-border pt-8">
      <h2 id="stock-heading" className="text-xl font-semibold">
        Stock
      </h2>
      {result?.ok ? (
        <>
          <Numbers stock={result.data} />
          <StockForm action={changeStock.bind(null, productId, randomUUID())} />
          <History movements={result.data.movements} />
        </>
      ) : (
        <Unavailable result={result} service="Inventory Service" />
      )}
    </section>
  );
}

function Numbers({ stock }: { stock: Stock }) {
  const numbers = [
    ["Available", stock.available],
    ["Promised to orders", stock.reserved],
    ["In the warehouse", stock.onHand],
  ] as const;
  return (
    <dl className="mt-4 grid grid-cols-3 gap-4">
      {numbers.map(([name, value]) => (
        <div key={name} className="flex flex-col-reverse justify-end">
          <dt className="text-sm text-muted">{name}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString("en-US")}</dd>
        </div>
      ))}
    </dl>
  );
}

function History({ movements }: { movements: Stock["movements"] }) {
  if (movements.length === 0) return null;
  return (
    <>
      <h3 className="mt-8 font-semibold">Latest changes</h3>
      <ul role="list" className="mt-3 divide-y divide-border border-y border-border text-sm">
        {movements.map((m) => (
          <li key={m.id} className="flex justify-between gap-6 py-3">
            <div className="min-w-0 break-words">
              <p>
                {m.orderId ? (
                  <Link href={`/admin/orders/${m.orderId}`} className="underline underline-offset-4">
                    {reasonName(m.reason)}
                  </Link>
                ) : (
                  reasonName(m.reason)
                )}
                {m.note && `: ${m.note}`}
              </p>
              <p className="text-muted">
                {formatTime(m.at)}
                {m.actor && ` by ${m.actor}`}
              </p>
            </div>
            <p className="shrink-0 text-right tabular-nums">
              {m.change > 0 ? `+${m.change}` : `−${-m.change}`}
              <span className="block text-muted">{m.onHand} left</span>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}

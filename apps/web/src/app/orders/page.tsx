import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { listOrders } from "@/lib/orders/client";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { OrderTable } from "./_components/order-table";

export const metadata: Metadata = { title: "Your orders" };
export const instant = false;

const link = "underline underline-offset-4";

export default async function OrdersPage({ searchParams }: PageProps<"/orders">) {
  await requireUser("/orders");
  const { cursor } = await searchParams;
  const query = new URLSearchParams(typeof cursor === "string" ? { cursor } : {});
  const result = hasAccounts() ? await unlessDown(() => listOrders(query.toString())) : null;
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight">Your orders</h1>
      {!result ? (
        <p role="status" className="mt-6 text-muted">
          Your orders can&apos;t be shown right now. Please try again in a moment.
        </p>
      ) : !result.ok || result.data.items.length === 0 ? (
        <p className="mt-6 text-muted">
          There is nothing here yet.{" "}
          <Link href="/products" className={link}>
            Browse the products
          </Link>
        </p>
      ) : (
        <>
          <OrderTable orders={result.data.items} path="/orders" />
          {result.data.page.hasMore && (
            <p className="mt-6 text-sm">
              <Link href={`/orders?cursor=${result.data.page.nextCursor}`} className={link}>
                Older orders
              </Link>
            </p>
          )}
        </>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Button } from "@/app/_components/button";
import { inputStyle } from "@/app/_components/field";
import { OrderTable } from "@/app/orders/_components/order-table";
import { requireRole } from "@/lib/auth/session";
import { listAllOrders } from "@/lib/orders/client";
import { STATUS } from "@/lib/orders/labels";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { Unavailable } from "../_unavailable";

export const metadata: Metadata = { title: "Manage orders" };
export const instant = false;

const link = "underline underline-offset-4";

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  await requireRole("admin", "/admin/orders");
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const name of ["reference", "status", "cursor"]) {
    const value = params[name];
    if (typeof value === "string" && value.trim()) query.set(name, value.trim());
  }
  const result = hasAccounts() ? await unlessDown(() => listAllOrders(query.toString())) : null;
  const next = new URLSearchParams(query);
  if (result?.ok && result.data.page.nextCursor) next.set("cursor", result.data.page.nextCursor);
  return (
    <section aria-labelledby="heading">
      <h1 id="heading" className="text-3xl font-semibold tracking-tight">
        Orders
      </h1>
      <Form action="/admin/orders" role="search" key={query.toString()} className="mt-6 flex flex-wrap items-end gap-4">
        <label className="text-sm font-medium">
          Order number
          <input type="search" name="reference" maxLength={20} placeholder="NX-…" defaultValue={query.get("reference") ?? ""} className={inputStyle} />
        </label>
        <label className="text-sm font-medium">
          Status
          <select name="status" defaultValue={query.get("status") ?? ""} className={inputStyle}>
            <option value="">All</option>
            {Object.entries(STATUS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary" className="py-2.5">
          Search
        </Button>
      </Form>
      {!result || (!result.ok && result.code === "MISSING_PERMISSION") ? (
        <Unavailable result={result} service="Order Service" />
      ) : !result.ok || result.data.items.length === 0 ? (
        <p role="status" className="mt-6 text-muted">
          No orders match.{" "}
          <Link href="/admin/orders" className={link}>
            Show all
          </Link>
        </p>
      ) : (
        <OrderTable orders={result.data.items} path="/admin/orders" />
      )}
      {result?.ok && result.data.page.hasMore && (
        <p className="mt-6 text-sm">
          <Link href={`/admin/orders?${next}`} className={link}>
            Older orders
          </Link>
        </p>
      )}
    </section>
  );
}

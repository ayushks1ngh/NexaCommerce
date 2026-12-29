import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/app/_components/action-button";
import { OrderDetail } from "@/app/orders/_components/order-detail";
import { requireRole } from "@/lib/auth/session";
import { getAnyOrder } from "@/lib/orders/client";
import { STATUS } from "@/lib/orders/labels";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { Unavailable } from "../../_unavailable";
import { move } from "../actions";

export const metadata: Metadata = { title: "Manage order" };
export const instant = false;

export default async function AdminOrderPage({ params }: PageProps<"/admin/orders/[orderId]">) {
  await requireRole("admin", "/admin/orders");
  const { orderId } = await params;
  const result = hasAccounts() ? await unlessDown(() => getAnyOrder(orderId)) : null;
  if (result && !result.ok && result.code !== "MISSING_PERMISSION") notFound();
  if (!result?.ok) return <Unavailable result={result} service="Order Service" />;
  const order = result.data;
  return (
    <div className="max-w-2xl">
      <p className="text-sm">
        <Link href="/admin/orders" className="underline underline-offset-4">
          Orders
        </Link>
      </p>
      <h1 className="mt-2 break-words text-3xl font-semibold tracking-tight">
        Order <span className="whitespace-nowrap">{order.reference}</span>
      </h1>
      <section aria-label="Status" className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-md border border-border p-4">
        <p className="text-sm">{STATUS[order.status]}</p>
        {order.nextStatuses.map((status) => (
          <ActionButton key={status} action={move.bind(null, order.id, status)}>
            {`Mark as ${STATUS[status].toLowerCase()}`}
          </ActionButton>
        ))}
      </section>
      <p className="mt-4 break-words text-sm text-muted">Customer {order.customerId}</p>
      <OrderDetail order={order} />
    </div>
  );
}

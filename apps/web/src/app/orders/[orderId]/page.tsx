import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireUser } from "@/lib/auth/session";
import { getOrder } from "@/lib/orders/client";
import type { Order, OrderStatus } from "@/lib/orders/types";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { OrderDetail } from "../_components/order-detail";

export const metadata: Metadata = { title: "Order" };
export const instant = false;

const link = "underline underline-offset-4";

export default async function OrderPage({ params }: PageProps<"/orders/[orderId]">) {
  const { orderId } = await params;
  await requireUser(`/orders/${encodeURIComponent(orderId)}`);
  const result = hasAccounts() ? await unlessDown(() => getOrder(orderId)) : null;
  // Also for somebody else's order: that it exists is none of their business.
  if (result && !result.ok) notFound();
  return (
    <div className="max-w-2xl">
      <p className="text-sm">
        <Link href="/orders" className={link}>
          Your orders
        </Link>
      </p>
      {result ? (
        <>
          <h1 className="mt-2 break-words text-3xl font-semibold tracking-tight">
            Order <span className="whitespace-nowrap">{result.data.reference}</span>
          </h1>
          <p role="status" className="mt-4">
            {message(result.data)}
          </p>
          <OrderDetail order={result.data} />
        </>
      ) : (
        <p role="status" className="mt-6 text-muted">
          This order can&apos;t be shown right now. Please try again in a moment.
        </p>
      )}
    </div>
  );
}

function message({ id, status }: Order): ReactNode {
  const messages: Record<OrderStatus, ReactNode> = {
    pending_payment:
      "We have your order, but don't know yet whether the payment went through. That usually takes less than a minute. Please don't order again; reload this page instead.",
    payment_failed: (
      <>
        The payment was declined, so nothing was ordered. Your cart is still there.{" "}
        {/* The ID makes it a new form, not one that was already sent. */}
        <Link href={`/checkout?after=${id}`} className={link}>
          Try again
        </Link>
      </>
    ),
    confirmed: "Thank you. Your order is confirmed and will be shipped next.",
    shipped: "Your order is on its way.",
    delivered: "Your order was delivered.",
  };
  return messages[status];
}

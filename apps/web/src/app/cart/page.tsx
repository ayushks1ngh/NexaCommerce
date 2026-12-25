import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getCart, hasCart } from "@/lib/cart/client";
import { hasOrders } from "@/lib/orders/client";
import { unlessDown } from "@/lib/services/client";
import { CartView } from "./cart-view";

export const metadata: Metadata = { title: "Cart" };
export const instant = false;

export default async function CartPage() {
  await requireUser("/cart");
  const result = hasCart() ? await unlessDown(getCart) : null;
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight">Cart</h1>
      {result?.ok ? (
        <CartView cart={result.data} canOrder={hasOrders()} />
      ) : (
        <p role="status" className="mt-6 text-muted">
          Your cart can&apos;t be shown right now. Please try again in a moment.
        </p>
      )}
    </div>
  );
}

import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AddressLines } from "@/app/_components/address-lines";
import { OrderLines } from "@/app/orders/_components/order-lines";
import { requireUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { getQuote } from "@/lib/orders/client";
import { PAYMENT } from "@/lib/orders/labels";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { getAddresses } from "@/lib/users/client";
import { order } from "./actions";
import { CheckoutForm } from "./checkout-form";

export const metadata: Metadata = { title: "Checkout" };
export const instant = false;

const link = "underline underline-offset-4";

export default async function CheckoutPage({ searchParams }: PageProps<"/checkout">) {
  await requireUser("/checkout");
  const { after } = await searchParams;
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Checkout</h1>
      <Checkout formKey={String(after)} />
    </div>
  );
}

async function Checkout({ formKey }: { formKey: string }) {
  const loaded = hasAccounts()
    ? await unlessDown(() => Promise.all([getQuote(), getAddresses()]))
    : null;
  if (!loaded) return <Notice>Ordering isn&apos;t possible right now. Please try again in a moment.</Notice>;
  const [quote, addresses] = loaded;
  if (!addresses.ok) return <Notice>This account is suspended and can&apos;t order. Please contact support.</Notice>;
  if (!quote.ok) {
    return quote.code === "CART_EMPTY" ? (
      <Notice>
        Your cart is empty.{" "}
        <Link href="/products" className={link}>
          Browse the products
        </Link>
      </Notice>
    ) : (
      <Notice>
        Something in your cart is no longer for sale. Please remove it first.{" "}
        <Link href="/cart" className={link}>
          Back to the cart
        </Link>
      </Notice>
    );
  }
  const { cartVersion, total } = quote.data;
  const missing = quote.data.items.filter((item) => item.available < item.quantity);
  return (
    <>
      <section aria-label="What you order" className="mt-6">
        <OrderLines {...quote.data} />
        <p className="mt-4 text-sm">
          <Link href="/cart" className={link}>
            Change the cart
          </Link>
        </p>
      </section>
      {missing.length > 0 ? (
        <Notice>
          There isn&apos;t enough of everything:{" "}
          {missing.map((i) => `${i.name} (${i.available === 0 ? "sold out" : `${i.available} left`})`).join(", ")}. Please{" "}
          <Link href="/cart" className={link}>
            change your cart
          </Link>{" "}
          first.
        </Notice>
      ) : addresses.data.items.length === 0 ? (
        <Notice>
          You need an address to order.{" "}
          <Link href="/account/addresses/new?for=checkout" className={link}>
            Add an address
          </Link>
        </Notice>
      ) : (
        <CheckoutForm
          key={formKey}
          action={order.bind(null, { cartVersion, total, key: randomUUID() })}
          addresses={addresses.data.items.map((address) => ({
            value: address.id,
            label: <AddressLines address={address} />,
          }))}
          payments={Object.entries(PAYMENT).map(([value, label]) => ({ value, label }))}
          total={formatMoney(total)}
        />
      )}
    </>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mt-6 rounded-md border border-border p-4 text-sm">
      {children}
    </p>
  );
}

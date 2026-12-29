import { connection } from "next/server";
import { addToCart } from "@/app/cart/actions";
import { isAuthConfigured } from "@/lib/auth/config";
import { getUser } from "@/lib/auth/session";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts, hasApi } from "@/lib/services/config";
import { getAvailability } from "@/lib/stock/client";
import { AddToCartForm } from "./add-to-cart-form";

const MANY = { availability: "in_stock", left: null } as const;

/** Whether it is there, and the way to buy it. Only Inventory can say "sold out", an outage can't. */
export async function Buy({ productId, path }: { productId: string; path: string }) {
  await connection(); // stock is asked for on every visit
  const result = hasApi() ? await unlessDown(() => getAvailability([productId])) : null;
  const stock = result?.ok ? result.data.items[0] : null;
  const { availability, left } = stock ?? MANY;
  return (
    <>
      {stock && (
        <p className="mt-2 text-sm font-medium">
          {availability === "in_stock" ? "In stock" : availability === "low" ? `Only ${left} left` : "Sold out"}
        </p>
      )}
      {availability !== "out_of_stock" && <AddToCart productId={productId} path={path} />}
    </>
  );
}

/** The form, or for visitors the way to sign in and back. Nothing without a cart service. */
async function AddToCart({ productId, path }: { productId: string; path: string }) {
  const user = await getUser();
  if (!hasAccounts() || !isAuthConfigured()) return null;
  if (!user) {
    return (
      <p className="mt-6">
        {/* Leaves the app, so not a prefetching <Link>. */}
        <a href={`/auth/login?returnTo=${encodeURIComponent(path)}`} className="underline underline-offset-4">
          Sign in to add this to a cart
        </a>
      </p>
    );
  }
  return <AddToCartForm action={addToCart.bind(null, productId, path)} />;
}

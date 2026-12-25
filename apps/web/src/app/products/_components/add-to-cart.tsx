import { addToCart } from "@/app/cart/actions";
import { isAuthConfigured } from "@/lib/auth/config";
import { getUser } from "@/lib/auth/session";
import { hasCart } from "@/lib/cart/client";
import { AddToCartForm } from "./add-to-cart-form";

/** The form, or for visitors the way to sign in and back. Nothing without a cart service. */
export async function AddToCart({ productId, path }: { productId: string; path: string }) {
  const user = await getUser();
  if (!hasCart() || !isAuthConfigured()) return null;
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

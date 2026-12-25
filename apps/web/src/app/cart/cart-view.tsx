import Link from "next/link";
import { ActionButton } from "@/app/_components/action-button";
import { Card } from "@/app/_components/card";
import type { Cart, CartItem } from "@/lib/cart/client";
import { formatMoney } from "@/lib/format";
import { changeQuantity, removeFromCart } from "./actions";
import { QuantityForm } from "./quantity-form";

const link = "underline underline-offset-4";
const notice = "rounded-md border border-border p-4 text-sm";

export function CartView({ cart, canOrder }: { cart: Cart; canOrder: boolean }) {
  if (cart.items.length === 0) {
    return (
      <p className="mt-6 text-muted">
        Your cart is empty.{" "}
        <Link href="/products" className={link}>
          Browse the products
        </Link>
      </p>
    );
  }
  const unavailable = cart.items.filter((item) => !item.available).length;
  return (
    <>
      <div role="status" className="mt-6 grid gap-3 empty:hidden">
        {!cart.current && (
          <p className={notice}>
            Current prices can&apos;t be loaded. You see those from when you added the products.
          </p>
        )}
        {unavailable > 0 && (
          <p className={notice}>
            {unavailable === 1 ? "One product is" : `${unavailable} products are`} no longer for sale
            and not part of the total.{canOrder && " Please remove what is gone before you order."}
          </p>
        )}
      </div>
      <ul role="list" className="mt-6 grid grid-cols-1 gap-4">
        {cart.items.map((item) => (
          <li key={item.productId}>
            <Card>
              <Item item={item} />
            </Card>
          </li>
        ))}
      </ul>
      <p className="mt-8 flex justify-between gap-4 border-t border-border pt-4 text-xl font-semibold">
        <span>Estimated total</span>
        <span>{formatMoney(cart.estimatedTotal)}</span>
      </p>
      <p className="mt-2 text-sm text-muted">
        Shipping is added at checkout, where prices are checked again.
      </p>
      {canOrder && cart.current && unavailable === 0 && (
        <p className="mt-6">
          <Link
            href="/checkout"
            className="inline-flex rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Go to checkout
          </Link>
        </p>
      )}
    </>
  );
}

function Item({ item }: { item: CartItem }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="break-words font-semibold">
          {item.slug ? (
            <Link href={`/products/${item.slug}`} className="hover:underline">
              {item.name}
            </Link>
          ) : (
            item.name
          )}
        </h2>
        {item.available ? (
          <>
            <p className="mt-1 text-sm text-muted">{formatMoney(item.unitPrice)} each</p>
            {item.previousPrice && (
              <p className="mt-1 text-sm">
                The price has changed. It was {formatMoney(item.previousPrice)}.
              </p>
            )}
            <p className="mt-2 font-medium">{formatMoney(item.lineTotal)}</p>
          </>
        ) : (
          <p className="mt-1 text-sm">No longer for sale</p>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {item.available && (
          <QuantityForm
            // Start again from what was saved.
            key={item.quantity}
            id={item.productId}
            name={item.name}
            quantity={item.quantity}
            action={changeQuantity.bind(null, item.productId)}
          />
        )}
        <ActionButton action={removeFromCart.bind(null, item.productId)} description={item.name}>
          Remove
        </ActionButton>
      </div>
    </div>
  );
}

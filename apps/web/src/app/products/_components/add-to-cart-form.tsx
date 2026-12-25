"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { AddState } from "@/app/cart/actions";
import { Button } from "@/app/_components/button";
import { inputStyle } from "@/app/_components/field";
import { MAX_QUANTITY } from "@/lib/cart/quantity";

type AddToCartFormProps = { action: (state: AddState, form: FormData) => Promise<AddState> };

export function AddToCartForm({ action }: AddToCartFormProps) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} className="mt-6">
      <div className="flex items-end gap-4">
        <label className="w-24 text-sm font-medium">
          Quantity
          <input
            type="number"
            name="quantity"
            min={1}
            max={MAX_QUANTITY}
            required
            defaultValue={1}
            aria-describedby="cart-message"
            className={inputStyle}
          />
        </label>
        <Button type="submit" disabled={pending} className="py-2.5">
          {pending ? "Adding…" : "Add to cart"}
        </Button>
      </div>
      {/* Always there, so that screen readers notice when it changes. */}
      <p id="cart-message" role="status" className="mt-3 min-h-6 text-sm">
        {state.added && (
          <>
            {state.added === 1 ? "Added to your cart." : `Added ${state.added} to your cart.`}{" "}
            <Link href="/cart" className="underline underline-offset-4">
              View cart
            </Link>
          </>
        )}
        {state.message && <span className="text-red-700 dark:text-red-400">{state.message}</span>}
      </p>
    </form>
  );
}

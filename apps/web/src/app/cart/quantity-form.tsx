"use client";

import { useActionState } from "react";
import { Button } from "@/app/_components/button";
import { inputStyle } from "@/app/_components/field";
import { MAX_QUANTITY } from "@/lib/cart/quantity";
import type { QuantityState } from "./actions";

type QuantityFormProps = {
  /** Unique on the page. */
  id: string;
  name: string;
  quantity: number;
  action: (state: QuantityState, form: FormData) => Promise<QuantityState>;
};

export function QuantityForm({ id, name, quantity, action }: QuantityFormProps) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <div className="flex items-end gap-2">
        <label className="w-20 text-sm font-medium">
          Quantity<span className="sr-only"> of {name}</span>
          <input
            type="number"
            name="quantity"
            min={1}
            max={MAX_QUANTITY}
            required
            defaultValue={quantity}
            aria-invalid={state.message ? true : undefined}
            aria-describedby={state.message ? `${id}-error` : undefined}
            className={inputStyle}
          />
        </label>
        <Button type="submit" variant="secondary" disabled={pending}>
          Update<span className="sr-only">: {name}</span>
        </Button>
      </div>
      {state.message && (
        <p id={`${id}-error`} role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}
    </form>
  );
}

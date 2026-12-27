"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/app/_components/button";
import type { CheckoutState } from "./actions";
import { RazorpayCard } from "./razorpay-card";

type Choice = { value: string; label: ReactNode };
type CheckoutFormProps = {
  action: (state: CheckoutState, form: FormData) => Promise<CheckoutState>;
  addresses: Choice[];
  payments: Choice[];
  /** Shown on the button: what pressing it costs. */
  total: string;
};

export function CheckoutForm({ action, addresses, payments, total }: CheckoutFormProps) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit} className="mt-8 grid gap-8">
      <Choices
        legend="Ship to"
        name="addressId"
        choices={addresses}
        chosen={state.addressId}
      >
        <Link href="/account/addresses/new?for=checkout" className="text-sm underline underline-offset-4">
          Add another address
        </Link>
      </Choices>
      <Choices
        legend="Payment"
        name="paymentMethod"
        choices={payments}
        chosen={state.paymentMethod}
        intro={
          <>
            <RazorpayCard />
            <p className="mt-5 text-sm font-medium">For testing, choose how the payment ends:</p>
          </>
        }
      />
      <div>
        {state.message && (
          <p role="alert" className="mb-4 text-sm text-red-700 dark:text-red-400">
            {state.message}{" "}
            {state.seeOrders && (
              <Link href="/orders" className="underline underline-offset-4">
                Your orders
              </Link>
            )}
          </p>
        )}
        <Button type="submit" disabled={pending} className="py-2.5">
          {pending ? "Placing your order…" : `Pay ${total} with Razorpay`}
        </Button>
      </div>
    </form>
  );
}

type ChoicesProps = {
  legend: string;
  name: string;
  choices: Choice[];
  chosen?: string;
  /** Between the heading and the choices. */
  intro?: ReactNode;
  children?: ReactNode;
};

function Choices({ legend, name, choices, chosen, intro, children }: ChoicesProps) {
  const start = choices.some((c) => c.value === chosen) ? chosen : choices[0]?.value;
  return (
    // React empties a form after submitting it; the key keeps the last choice.
    <fieldset key={start} className="min-w-0">
      <legend className="text-xl font-semibold">{legend}</legend>
      {intro && <div className="mt-3">{intro}</div>}
      <div className="my-3 grid grid-cols-1 gap-3">
        {choices.map(({ value, label }) => (
          <label key={value} className="flex items-start gap-3 rounded-md border border-border bg-surface p-4 text-sm">
            <input type="radio" name={name} value={value} required defaultChecked={value === start} className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 flex-1">{label}</span>
          </label>
        ))}
      </div>
      {children}
    </fieldset>
  );
}

"use client";

import { useActionState } from "react";
import { Button } from "@/app/_components/button";
import { Field, inputStyle } from "@/app/_components/field";
import { REASONS } from "@/lib/stock/reasons";
import type { StockState } from "../stock-actions";

type StockFormProps = { action: (state: StockState, form: FormData) => Promise<StockState> };

export function StockForm({ action }: StockFormProps) {
  const [state, submit, pending] = useActionState(action, {});
  const { values } = state;
  return (
    <form action={submit} className="mt-6 grid gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Change by"
          name="change"
          required
          inputMode="text"
          maxLength={7}
          pattern="[+\-]?[0-9]+"
          title="A whole number, for example 10 or -2"
          help="For example 10, or -2 to take away"
          defaultValue={values?.change}
        />
        <div>
          <label htmlFor="reason" className="text-sm font-medium">
            Reason
          </label>
          <select id="reason" name="reason" key={values?.reason} defaultValue={values?.reason} className={inputStyle}>
            {Object.entries(REASONS).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Field label="Note" name="note" maxLength={200} defaultValue={values?.note} />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Saving…" : "Change stock"}
        </Button>
        {/* Always there, so that screen readers notice when it changes. */}
        <p role="status" className="text-sm">
          {state.saved && "Stock changed"}
          {state.message && <span className="text-red-700 dark:text-red-400">{state.message}</span>}
        </p>
      </div>
    </form>
  );
}

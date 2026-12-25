"use client";

import { useActionState } from "react";
import { Button } from "@/app/_components/button";
import { inputStyle } from "@/app/_components/field";
import type { CategoryFormState } from "../actions";

type CategoryFormProps = {
  /** Unique on the page, for the fields' IDs. */
  id: string;
  action: (state: CategoryFormState, form: FormData) => Promise<CategoryFormState>;
  initial: CategoryFormState["values"];
  submitLabel: string;
};

const FIELDS = [
  { name: "name", label: "Name", required: true, maxLength: 80 },
  { name: "slug", label: "Web address", maxLength: 100 },
  { name: "position", label: "Position", type: "number", min: 0, max: 10000 },
] as const;

export function CategoryForm({ id, action, initial, submitLabel }: CategoryFormProps) {
  const [state, submit, pending] = useActionState(action, { values: initial, errors: {} });
  return (
    <form action={submit}>
      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-[2fr_2fr_1fr]">
        {FIELDS.map(({ name, label, ...input }) => {
          const error = state.errors[name];
          return (
            <div key={name}>
              <label htmlFor={`${id}-${name}`} className="text-sm font-medium">
                {label}
              </label>
              <input
                id={`${id}-${name}`}
                name={name}
                defaultValue={state.values[name]}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-${name}-error` : undefined}
                className={inputStyle}
                {...input}
              />
              {error && (
                <p id={`${id}-${name}-error`} className="mt-1 text-sm text-red-700 dark:text-red-400">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {state.message && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}
      <Button type="submit" variant="secondary" disabled={pending} className="mt-4">
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/app/_components/button";
import { Field, FieldError, inputStyle } from "@/app/_components/field";
import type { AddressFormState, AddressValues } from "@/lib/users/address-form";

type AddressFormProps = {
  action: (state: AddressFormState, form: FormData) => Promise<AddressFormState>;
  initial: AddressValues;
  // From the server: a browser may name countries differently, and the two
  // versions of the page would then not match.
  countries: { code: string; name: string }[];
  cancelTo?: string;
};

export function AddressForm({ action, initial, countries, cancelTo = "/account" }: AddressFormProps) {
  const [state, submit, pending] = useActionState(action, {
    values: initial,
    errors: {},
  });
  const { values, errors } = state;
  const field = (name: Exclude<keyof AddressValues, "isDefault">) => ({
    name,
    defaultValue: values[name],
    error: errors[name],
  });

  return (
    <form action={submit} className="mt-6 grid gap-5">
      {state.message && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}
      <Field label="Full name" required maxLength={100} autoComplete="name" {...field("recipientName")} />
      <Field label="Address" required maxLength={200} autoComplete="address-line1" {...field("line1")} />
      <Field label="Apartment, suite, floor" maxLength={200} autoComplete="address-line2" {...field("line2")} />
      <Field label="City" required maxLength={100} autoComplete="address-level2" {...field("city")} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="State or region" maxLength={100} autoComplete="address-level1" {...field("region")} />
        <Field label="Postal code" maxLength={20} autoComplete="postal-code" {...field("postalCode")} />
      </div>
      <div>
        <label htmlFor="countryCode" className="text-sm font-medium">
          Country
        </label>
        <select
          // React empties a form after submitting it. A new key makes the list
          // start from the submitted country again.
          key={values.countryCode}
          id="countryCode"
          name="countryCode"
          required
          defaultValue={values.countryCode}
          autoComplete="country"
          aria-invalid={errors.countryCode ? true : undefined}
          aria-describedby={errors.countryCode ? "countryCode-error" : undefined}
          className={inputStyle}
        >
          <option value="">Choose a country</option>
          {countries.map(({ code, name }) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        <FieldError name="countryCode" error={errors.countryCode} />
      </div>
      {initial.isDefault ? (
        <p className="text-sm text-muted">
          This is your default address. To change that, make another one the default.
        </p>
      ) : (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="isDefault" defaultChecked={values.isDefault} className="size-4" />
          Use as my default address
        </label>
      )}
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save address"}
        </Button>
        <Link href={cancelTo} className="text-sm underline underline-offset-4">
          Cancel
        </Link>
      </div>
    </form>
  );
}

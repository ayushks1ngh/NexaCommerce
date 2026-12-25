import type { FieldErrors } from "@/lib/services/client";
import type { Address, AddressInput } from "./types";

export type AddressValues = Record<
  Exclude<keyof AddressInput, "isDefault">,
  string
> & { isDefault: boolean };

export type AddressFormState = {
  values: AddressValues;
  errors: FieldErrors;
  message?: string;
};

/** What the form shows: an existing address, or an empty one. */
export function toValues(address?: Address): AddressValues {
  return {
    recipientName: address?.recipientName ?? "",
    line1: address?.line1 ?? "",
    line2: address?.line2 ?? "",
    city: address?.city ?? "",
    region: address?.region ?? "",
    postalCode: address?.postalCode ?? "",
    countryCode: address?.countryCode ?? "",
    isDefault: address?.isDefault ?? false,
  };
}

/** What was typed, to show again if something is wrong with it. */
export function readForm(form: FormData): AddressValues {
  const text = (name: string) => String(form.get(name) ?? "");
  return {
    recipientName: text("recipientName"),
    line1: text("line1"),
    line2: text("line2"),
    city: text("city"),
    region: text("region"),
    postalCode: text("postalCode"),
    countryCode: text("countryCode"),
    isDefault: form.get("isDefault") === "on",
  };
}

/** What the service gets. Optional fields left empty are null, not "". */
export function toInput(values: AddressValues): AddressInput {
  const { isDefault, ...fields } = values;
  const orNull = (value: string) => (value.trim() ? value : null);
  return {
    ...fields,
    line2: orNull(fields.line2),
    region: orNull(fields.region),
    postalCode: orNull(fields.postalCode),
    // The service has no "not the default": another address has to take over.
    ...(isDefault && { isDefault }),
  };
}

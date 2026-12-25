"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ButtonState } from "@/app/_components/action-button";
import { requireUser } from "@/lib/auth/session";
import { unlessDown, type Result } from "@/lib/services/client";
import { readForm, toInput, type AddressFormState } from "@/lib/users/address-form";
import * as users from "@/lib/users/client";

// Anyone can send a POST to these, not only our forms. So each checks for a
// signed-in person first, and the service only ever touches what is theirs.

const UNAVAILABLE = "We couldn't save this right now. Please try again in a moment.";

/** Refusals and outages become a message by the form, which keeps what was typed. */
async function attempt<T>(work: () => Promise<Result<T>>) {
  const result = await unlessDown(work);
  if (!result) return { errors: {}, message: UNAVAILABLE };
  if (result.ok) return null;
  if (result.code === "ACCOUNT_SUSPENDED" || result.code === "ADDRESS_NOT_FOUND") {
    redirect("/account"); // which explains it, or no longer lists it
  }
  const message =
    result.code === "ADDRESS_LIMIT"
      ? "You've saved as many addresses as an account can hold. Delete one first."
      : "Please check the marked fields.";
  return { errors: result.errors, message };
}

function done(to: "/account" | "/checkout" = "/account"): never {
  revalidatePath("/account");
  redirect(to);
}

export async function saveAddress(
  id: string | null,
  forCheckout: boolean,
  _previous: AddressFormState,
  form: FormData
): Promise<AddressFormState> {
  await requireUser("/account");
  const values = readForm(form);
  const input = toInput(values);
  const failure = await attempt(() =>
    id ? users.changeAddress(id, input) : users.addAddress(input)
  );
  if (failure) return { values, ...failure };
  done(forCheckout ? "/checkout" : "/account");
}

export type NameFormState = { name: string; error?: string; saved?: boolean };

export async function saveName(
  _previous: NameFormState,
  form: FormData
): Promise<NameFormState> {
  await requireUser("/account");
  const name = String(form.get("displayName") ?? "");
  const failure = await attempt(() =>
    users.changeProfile({ displayName: name.trim() || null })
  );
  if (failure) return { name, error: failure.errors.displayName ?? failure.message };
  revalidatePath("/account");
  return { name: name.trim(), saved: true };
}

export async function makeDefault(id: string): Promise<ButtonState> {
  await requireUser("/account");
  const failure = await attempt(() => users.changeAddress(id, { isDefault: true }));
  if (failure) return { message: failure.message };
  done();
}

export async function removeAddress(id: string): Promise<ButtonState> {
  await requireUser("/account");
  const failure = await attempt(() => users.deleteAddress(id));
  if (failure) return { message: failure.message };
  done();
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { toValues } from "@/lib/users/address-form";
import { hasUserService } from "@/lib/users/client";
import { COUNTRIES } from "@/lib/users/countries";
import { AddressForm } from "../../_components/address-form";
import { saveAddress } from "../../actions";

export const metadata: Metadata = { title: "Add an address" };
export const instant = false;

export default async function NewAddressPage() {
  await requireUser("/account/addresses/new");
  if (!hasUserService()) notFound();

  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-semibold tracking-tight">Add an address</h1>
      <AddressForm action={saveAddress.bind(null, null)} initial={toValues()} countries={COUNTRIES} />
    </div>
  );
}

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ActionButton } from "@/app/_components/action-button";
import { requireUser } from "@/lib/auth/session";
import { hasAccounts } from "@/lib/services/config";
import { toValues } from "@/lib/users/address-form";
import { getAddress } from "@/lib/users/client";
import { COUNTRIES } from "@/lib/users/countries";
import { AddressForm } from "../../_components/address-form";
import { removeAddress, saveAddress } from "../../actions";

export const metadata: Metadata = { title: "Edit address" };
export const instant = false;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export default async function EditAddressPage({
  params,
}: {
  params: Promise<{ addressId: string }>;
}) {
  const { addressId } = await params;
  await requireUser("/account");
  if (!hasAccounts() || !UUID.test(addressId)) notFound();
  const address = await getAddress(addressId);
  if (!address.ok) {
    if (address.code === "ACCOUNT_SUSPENDED") redirect("/account");
    notFound();
  }

  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-semibold tracking-tight">Edit address</h1>
      <AddressForm
        action={saveAddress.bind(null, addressId, false)}
        initial={toValues(address.data)}
        countries={COUNTRIES}
      />
      <section aria-labelledby="delete-heading" className="mt-12 border-t border-border pt-6">
        <h2 id="delete-heading" className="text-lg font-semibold">
          Delete this address
        </h2>
        <p className="mt-1 mb-4 text-sm text-muted">
          It disappears from your account. This can&apos;t be undone.
        </p>
        <ActionButton action={removeAddress.bind(null, addressId)}>Delete address</ActionButton>
      </section>
    </div>
  );
}

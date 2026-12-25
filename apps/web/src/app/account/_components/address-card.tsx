import Link from "next/link";
import { ActionButton } from "@/app/_components/action-button";
import { AddressLines } from "@/app/_components/address-lines";
import { Card } from "@/app/_components/card";
import type { Address } from "@/lib/users/types";
import { makeDefault } from "../actions";

export function AddressCard({ address }: { address: Address }) {
  const { id, line1 } = address;

  return (
    <Card>
      {address.isDefault && <p className="mb-2 text-sm font-medium text-muted">Default</p>}
      <address className="not-italic">
        <AddressLines address={address} />
      </address>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Link href={`/account/addresses/${id}`} className="text-sm underline underline-offset-4">
          Edit<span className="sr-only">: {line1}</span>
        </Link>
        {!address.isDefault && (
          <ActionButton action={makeDefault.bind(null, id)} description={line1}>
            Make default
          </ActionButton>
        )}
      </div>
    </Card>
  );
}

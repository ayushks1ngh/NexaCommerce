import Link from "next/link";
import { ActionButton } from "@/app/_components/action-button";
import { Card } from "@/app/_components/card";
import { countryName } from "@/lib/users/countries";
import type { Address } from "@/lib/users/types";
import { makeDefault } from "../actions";

export function AddressCard({ address }: { address: Address }) {
  const { id, recipientName, line1, line2, city, region, postalCode } = address;
  const lines = [
    line1,
    line2,
    [city, region, postalCode].filter(Boolean).join(", "),
    countryName(address.countryCode),
  ].filter(Boolean);

  return (
    <Card>
      {address.isDefault && <p className="mb-2 text-sm font-medium text-muted">Default</p>}
      <address className="break-words text-sm not-italic">
        <span className="font-medium">{recipientName}</span>
        {lines.map((line, i) => (
          <span key={i} className="block">
            {line}
          </span>
        ))}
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

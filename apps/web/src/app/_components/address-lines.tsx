import { countryName } from "@/lib/users/countries";
import type { Address } from "@/lib/users/types";

/** A postal address, one line per part. */
export function AddressLines({ address }: { address: Omit<Address, "id" | "isDefault"> }) {
  const { recipientName, line1, line2, city, region, postalCode, countryCode } = address;
  const lines = [
    line1,
    line2,
    [city, region, postalCode].filter(Boolean).join(", "),
    countryName(countryCode),
  ].filter(Boolean);
  return (
    <span className="block break-words text-sm">
      <span className="font-medium">{recipientName}</span>
      {lines.map((line, i) => (
        <span key={i} className="block">
          {line}
        </span>
      ))}
    </span>
  );
}

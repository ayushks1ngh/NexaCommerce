export type Profile = { id: string; displayName: string | null; status: string };

export type AddressInput = {
  recipientName: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  countryCode: string;
  isDefault?: true;
};

export type Address = Omit<AddressInput, "isDefault"> & {
  id: string;
  isDefault: boolean;
};

/** A message per field name. */
export type FieldErrors = Record<string, string>;

import type { FieldErrors } from "@/lib/services/client";
import { toAmount } from "./search";
import type { AdminProduct, ProductInput } from "./types";

export type ProductValues = Record<
  "name" | "sku" | "slug" | "price" | "categoryId" | "description" | "imageUrl" | "imageAlt",
  string
>;
export type ProductFormState = { values: ProductValues; errors: FieldErrors; message?: string };

export function toValues(product?: AdminProduct): ProductValues {
  return {
    name: product?.name ?? "",
    sku: product?.sku ?? "",
    slug: product?.slug ?? "",
    price: product?.price.amount ?? "",
    categoryId: product?.category.id ?? "",
    description: product?.description ?? "",
    imageUrl: product?.image?.url ?? "",
    imageAlt: product?.image?.alt ?? "",
  };
}

export function readForm(form: FormData): ProductValues {
  const values = toValues();
  for (const name of Object.keys(values) as (keyof ProductValues)[]) {
    values[name] = String(form.get(name) ?? "");
  }
  return values;
}

export function toInput(v: ProductValues): ProductInput {
  return {
    name: v.name,
    sku: v.sku,
    slug: v.slug.trim() || toSlug(v.name),
    // What isn't a price goes on as typed, and the service refuses it.
    price: { amount: toAmount(v.price) ?? v.price, currency: "USD" },
    categoryId: v.categoryId,
    // Browsers send line breaks as \r\n.
    description: v.description.replaceAll("\r\n", "\n"),
    image: v.imageUrl.trim() || v.imageAlt.trim() ? { url: v.imageUrl.trim(), alt: v.imageAlt } : null,
  };
}

/** "Crème Brûlée Set (6)" becomes "creme-brulee-set-6". */
export const toSlug = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 100)
    .replace(/^-|-$/g, "");

const FIELDS: Record<string, keyof ProductValues> = {
  "price.amount": "price",
  "image.url": "imageUrl",
  "image.alt": "imageAlt",
};
const MESSAGES: Partial<Record<keyof ProductValues, string>> = {
  slug: "Use lower case letters, digits and single hyphens.",
  price: "Enter a price above zero, such as 19.99.",
  categoryId: "Choose a category.",
  imageUrl: "Enter an address that starts with https://",
  imageAlt: "Describe the picture, for people who can't see it.",
};

/** The service's errors, by the form's fields and in its words. */
export function toFormErrors(code: string, errors: FieldErrors): FieldErrors {
  return Object.fromEntries(
    Object.entries(errors).map(([field, message]) => {
      const name = FIELDS[field] ?? (field as keyof ProductValues);
      return [name, code === "ALREADY_USED" ? message : (MESSAGES[name] ?? message)];
    })
  );
}

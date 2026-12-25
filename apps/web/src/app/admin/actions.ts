"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import type { ButtonState } from "@/app/_components/action-button";
import { requireRole } from "@/lib/auth/session";
import * as catalog from "@/lib/products/admin";
import { CATALOG_TAG } from "@/lib/products/catalog";
import { readForm, toFormErrors, toInput, toSlug, type ProductFormState } from "@/lib/products/product-form";
import { unlessDown, type FieldErrors, type Result } from "@/lib/services/client";

// Anyone can send a POST to these. The role is checked here, and the service
// checks the permission in the access token.

const MESSAGES: Record<string, string> = {
  MISSING_PERMISSION: "Your account doesn't have the permission for this.",
  CHANGED_MEANWHILE:
    "Somebody else changed this product since you opened it. Copy what you need, then reload the page.",
  CATEGORY_IN_USE: "This category still has products. Move them to another one first.",
  PRODUCT_NOT_FOUND: "This product no longer exists.",
  CATEGORY_NOT_FOUND: "This category no longer exists.",
};

async function attempt<T>(work: () => Promise<Result<T>>) {
  const result = await unlessDown(work);
  if (result?.ok) {
    updateTag(CATALOG_TAG); // customers see the change at once
    return { done: true as const, data: result.data };
  }
  return {
    done: false as const,
    code: result?.code ?? "",
    errors: result?.errors ?? {},
    message: result
      ? (MESSAGES[result.code] ?? "Please check the marked fields.")
      : "We couldn't save this right now. Please try again in a moment.",
  };
}

export async function saveProduct(
  existing: { id: string; version: number } | null,
  _previous: ProductFormState,
  form: FormData
): Promise<ProductFormState> {
  await requireRole("admin", "/admin/products");
  const values = readForm(form);
  const product = toInput(values);
  const outcome = await attempt(() =>
    existing
      ? catalog.changeProduct(existing.id, existing.version, product)
      : catalog.addProduct(product)
  );
  if (outcome.done) redirect(`/admin/products/${outcome.data.id}?saved=1`);
  return { values, message: outcome.message, errors: toFormErrors(outcome.code, outcome.errors) };
}

export async function publish(id: string, version: number, published: boolean): Promise<ButtonState> {
  await requireRole("admin", "/admin/products");
  const outcome = await attempt(() => catalog.publishProduct(id, version, published));
  if (outcome.done) redirect(`/admin/products/${id}`);
  return { message: outcome.message };
}

export type CategoryFormState = {
  values: { name: string; slug: string; position: string };
  errors: FieldErrors;
  message?: string;
};

export async function saveCategory(
  id: string | null,
  _previous: CategoryFormState,
  form: FormData
): Promise<CategoryFormState> {
  await requireRole("admin", "/admin/categories");
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const values = { name: text("name"), slug: text("slug"), position: text("position") };
  const category = {
    name: values.name,
    slug: values.slug || toSlug(values.name),
    position: Number(values.position || 0),
  };
  const outcome = await attempt(() =>
    id ? catalog.changeCategory(id, category) : catalog.addCategory(category)
  );
  if (outcome.done) redirect("/admin/categories");
  return { values, errors: outcome.errors, message: outcome.message };
}

export async function removeCategory(id: string): Promise<ButtonState> {
  await requireRole("admin", "/admin/categories");
  const outcome = await attempt(() => catalog.deleteCategory(id));
  if (outcome.done) redirect("/admin/categories");
  return { message: outcome.message };
}

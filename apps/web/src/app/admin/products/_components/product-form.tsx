"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/app/_components/button";
import { Field, FieldError, inputStyle } from "@/app/_components/field";
import type { ProductFormState, ProductValues } from "@/lib/products/product-form";

type ProductFormProps = {
  action: (state: ProductFormState, form: FormData) => Promise<ProductFormState>;
  initial: ProductValues;
  categories: { id: string; name: string }[];
};

export function ProductForm({ action, initial, categories }: ProductFormProps) {
  const [state, submit, pending] = useActionState(action, { values: initial, errors: {} });
  const { values, errors } = state;
  const field = (name: keyof ProductValues) => ({
    name,
    defaultValue: values[name],
    error: errors[name],
  });
  const describe = (name: keyof ProductValues) => ({
    id: name,
    name,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    className: inputStyle,
  });

  return (
    <form action={submit} className="mt-6 grid gap-5">
      {state.message && (
        <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}
      <Field label="Name" required maxLength={150} {...field("name")} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Article number" required maxLength={40} {...field("sku")} />
        <Field label="Price in USD" required inputMode="decimal" {...field("price")} />
      </div>
      <div>
        <label htmlFor="categoryId" className="text-sm font-medium">
          Category
        </label>
        {/* A new key makes the list start from the submitted value again. */}
        <select key={values.categoryId} required defaultValue={values.categoryId} {...describe("categoryId")}>
          <option value="">Choose a category</option>
          {categories.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <FieldError name="categoryId" error={errors.categoryId} />
      </div>
      <Field
        label="Web address"
        maxLength={100}
        help="The end of the product's address. Made from the name if left empty. Changing it breaks existing links."
        {...field("slug")}
      />
      <div>
        <label htmlFor="description" className="text-sm font-medium">
          Description <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea rows={5} maxLength={5000} defaultValue={values.description} {...describe("description")} />
        <FieldError name="description" error={errors.description} />
      </div>
      <Field label="Picture address" type="url" placeholder="https://" {...field("imageUrl")} />
      <Field label="What the picture shows" maxLength={300} {...field("imageAlt")} />
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save product"}
        </Button>
        <Link href="/admin/products" className="text-sm underline underline-offset-4">
          Back to the list
        </Link>
      </div>
    </form>
  );
}

import type { Metadata } from "next";
import { ActionButton } from "@/app/_components/action-button";
import { Card } from "@/app/_components/card";
import { requireRole } from "@/lib/auth/session";
import { listCategories } from "@/lib/products/admin";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { Unavailable } from "../_unavailable";
import { removeCategory, saveCategory } from "../actions";
import { CategoryForm } from "./category-form";

export const metadata: Metadata = { title: "Manage categories" };
export const instant = false;

export default async function CategoriesPage() {
  await requireRole("admin", "/admin/categories");
  const result = hasAccounts() ? await unlessDown(listCategories) : null;

  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl font-semibold tracking-tight">Categories</h1>
      {!result?.ok ? (
        <Unavailable result={result} />
      ) : (
        <>
          <p className="mt-4 text-muted">The shop lists them by position, lowest first.</p>
          <ul className="mt-6 grid gap-4">
            {result.data.items.map(({ id, name, slug, position }) => (
              <li key={id}>
                <Card>
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end sm:gap-4">
                    <CategoryForm
                      // Start again from what was saved.
                      key={`${name} ${slug} ${position}`}
                      id={id}
                      action={saveCategory.bind(null, id)}
                      initial={{ name, slug, position: String(position) }}
                      submitLabel="Save"
                    />
                    <div>
                      <ActionButton action={removeCategory.bind(null, id)} description={name}>
                        Delete
                      </ActionButton>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <section aria-labelledby="add-heading" className="mt-10">
            <h2 id="add-heading" className="mb-4 text-xl font-semibold">
              Add a category
            </h2>
            <CategoryForm
              key={result.data.items.length}
              id="new"
              action={saveCategory.bind(null, null)}
              initial={{ name: "", slug: "", position: "0" }}
              submitLabel="Add category"
            />
          </section>
        </>
      )}
    </div>
  );
}

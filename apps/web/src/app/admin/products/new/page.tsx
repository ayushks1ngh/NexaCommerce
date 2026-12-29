import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth/session";
import { listCategories } from "@/lib/products/admin";
import { toValues } from "@/lib/products/product-form";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { Unavailable } from "../../_unavailable";
import { saveProduct } from "../../actions";
import { ProductForm } from "../_components/product-form";

export const metadata: Metadata = { title: "Add a product" };
export const instant = false;

export default async function NewProductPage() {
  await requireRole("admin", "/admin/products/new");
  const categories = hasAccounts() ? await unlessDown(listCategories) : null;

  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-semibold tracking-tight">Add a product</h1>
      {!categories?.ok ? (
        <Unavailable result={categories} />
      ) : categories.data.items.length === 0 ? (
        <p className="mt-6 text-muted">
          A product needs a category.{" "}
          <Link href="/admin/categories" className="underline underline-offset-4">
            Add one first
          </Link>
        </p>
      ) : (
        <>
          <p className="mt-4 text-muted">It is saved as a draft. You decide when customers see it.</p>
          <ProductForm action={saveProduct.bind(null, null)} initial={toValues()} categories={categories.data.items} />
        </>
      )}
    </div>
  );
}

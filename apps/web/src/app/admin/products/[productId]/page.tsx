import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "@/app/_components/action-button";
import { requireRole } from "@/lib/auth/session";
import { getAdminProduct, listCategories } from "@/lib/products/admin";
import { toValues } from "@/lib/products/product-form";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { Unavailable } from "../../_unavailable";
import { publish, saveProduct } from "../../actions";
import { StockSection } from "../_components/stock-section";
import { ProductForm } from "../_components/product-form";

export const metadata: Metadata = { title: "Edit product" };
export const instant = false;

export default async function EditProductPage({
  params,
  searchParams,
}: PageProps<"/admin/products/[productId]">) {
  await requireRole("admin", "/admin/products");
  const { productId } = await params;
  const loaded = hasAccounts()
    ? await unlessDown(() => Promise.all([getAdminProduct(productId), listCategories()]))
    : null;
  if (!loaded) return <Unavailable result={null} />;
  const [found, categories] = loaded;
  if (!found.ok && found.code !== "MISSING_PERMISSION") notFound();
  if (!found.ok || !categories.ok) return <Unavailable result={found} />;

  const product = found.data;
  const published = product.status === "published";
  return (
    <div className="max-w-xl">
      <h1 className="break-words text-3xl font-semibold tracking-tight">{product.name}</h1>
      {(await searchParams).saved && (
        <p role="status" className="mt-4 text-sm font-medium">
          Saved
        </p>
      )}
      <section aria-label="Publication" className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-md border border-border p-4">
        <p className="text-sm">
          {published ? (
            <>
              Customers can see it.{" "}
              <Link href={`/products/${product.slug}`} className="underline underline-offset-4">
                Open in the shop
              </Link>
            </>
          ) : (
            "Draft: customers can't see it."
          )}
        </p>
        <ActionButton action={publish.bind(null, product.id, product.version, !published)}>
          {published ? "Withdraw" : "Publish"}
        </ActionButton>
      </section>
      <ProductForm
        // Start again from what was saved.
        key={product.version}
        action={saveProduct.bind(null, { id: product.id, version: product.version })}
        initial={toValues(product)}
        categories={categories.data.items}
      />
      <StockSection productId={product.id} />
    </div>
  );
}

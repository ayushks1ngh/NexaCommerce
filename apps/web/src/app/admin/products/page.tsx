import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Button } from "@/app/_components/button";
import { inputStyle } from "@/app/_components/field";
import { requireRole } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { listProducts } from "@/lib/products/admin";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { getLevels } from "@/lib/stock/client";
import { Unavailable } from "../_unavailable";

export const metadata: Metadata = { title: "Manage products" };
export const instant = false;

const link = "underline underline-offset-4";

export default async function AdminProductsPage({ searchParams }: PageProps<"/admin/products">) {
  await requireRole("admin", "/admin/products");
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const name of ["q", "status", "cursor"]) {
    const value = params[name];
    if (typeof value === "string" && value.trim()) query.set(name, value.trim());
  }
  const result = hasAccounts() ? await unlessDown(() => listProducts(query.toString())) : null;
  // A courtesy: without it, the list still works.
  const ids = result?.ok ? result.data.items.map((p) => p.id) : [];
  const levels = ids.length > 0 && hasAccounts() ? await unlessDown(() => getLevels(ids)) : null;
  const available = levels?.ok ? new Map(levels.data.items.map((l) => [l.productId, l.available])) : null;
  const next = new URLSearchParams(query);
  if (result?.ok && result.data.page.nextCursor) next.set("cursor", result.data.page.nextCursor);

  return (
    <section aria-labelledby="heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 id="heading" className="text-3xl font-semibold tracking-tight">
          Products
        </h1>
        <Link href="/admin/products/new" className={`text-sm ${link}`}>
          Add a product
        </Link>
      </div>
      <Form action="/admin/products" role="search" key={query.toString()} className="mt-6 flex flex-wrap items-end gap-4">
        <label className="text-sm font-medium">
          Search
          <input type="search" name="q" maxLength={100} defaultValue={query.get("q") ?? ""} className={inputStyle} />
        </label>
        <label className="text-sm font-medium">
          Show
          <select name="status" defaultValue={query.get("status") ?? ""} className={inputStyle}>
            <option value="">All</option>
            <option value="published">Published</option>
            <option value="draft">Drafts</option>
          </select>
        </label>
        <Button type="submit" variant="secondary" className="py-2.5">
          Search
        </Button>
      </Form>
      {!result ? (
        <Unavailable result={null} />
      ) : !result.ok ? (
        result.code === "MISSING_PERMISSION" ? <Unavailable result={result} /> : <Nothing />
      ) : result.data.items.length === 0 ? (
        <Nothing />
      ) : (
        <div className="mt-6 overflow-x-auto" tabIndex={0} role="region" aria-label="Product table">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                {["Name", "Article number", "Category", "Price", "Status", ...(available ? ["Available"] : [])].map((name) => (
                  <th key={name} scope="col" className="py-2 pr-4 font-medium">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.data.items.map((product) => (
                <tr key={product.id} className="border-b border-border">
                  <td className="min-w-40 py-3 pr-4">
                    <Link href={`/admin/products/${product.id}`} className={link}>
                      {product.name}
                    </Link>
                  </td>
                  <td className="py-3 pr-4 whitespace-nowrap">{product.sku}</td>
                  <td className="py-3 pr-4">{product.category.name}</td>
                  <td className="py-3 pr-4 tabular-nums">{formatMoney(product.price)}</td>
                  <td className="py-3 pr-4">{product.status === "published" ? "Published" : "Draft"}</td>
                  {available && <td className="py-3 tabular-nums">{available.get(product.id) ?? 0}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result?.ok && result.data.page.hasMore && (
        <p className="mt-6 text-sm">
          <Link href={`/admin/products?${next}`} className={link}>
            More products
          </Link>
        </p>
      )}
    </section>
  );
}

function Nothing() {
  return (
    <p role="status" className="mt-6 text-muted">
      No products match.{" "}
      <Link href="/admin/products" className={link}>
        Show all
      </Link>
    </p>
  );
}

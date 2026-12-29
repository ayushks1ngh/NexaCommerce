import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getCategories, searchProducts } from "@/lib/products/catalog";
import { pageHref, readSearch, toQuery, type SearchParams } from "@/lib/products/search";
import { unlessDown } from "@/lib/services/client";
import { hasApi } from "@/lib/services/config";
import { ProductCard } from "./_components/product-card";
import { SearchForm } from "./_components/search-form";

export const metadata: Metadata = {
  title: "Products",
  description: "Browse the NexaCommerce product catalog.",
};

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <section aria-labelledby="products-heading">
      <h1 id="products-heading" className="text-2xl font-semibold tracking-tight">
        Products
      </h1>
      <Suspense fallback={<Loading />}>
        <Catalog searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const link = "text-sm underline underline-offset-4";

async function Catalog({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const search = readSearch(await searchParams);
  const loaded = hasApi()
    ? await unlessDown(() => Promise.all([getCategories(), searchProducts(toQuery(search))]))
    : null;
  if (!loaded) {
    return (
      <p role="status" className="mt-4 text-muted">
        The catalog can&apos;t be shown right now. Please try again in a moment.
      </p>
    );
  }
  const [categories, found] = loaded;
  const { items, page } = found ?? { items: [], page: { nextCursor: null } };

  return (
    <>
      <SearchForm search={search} categories={categories} />
      {items.length === 0 ? (
        <p role="status" className="mt-8 text-muted">
          No products match.{" "}
          <Link href="/products" className={link}>
            Show all products
          </Link>
        </p>
      ) : (
        <ul role="list" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((product) => (
            <li key={product.id} className="grid grid-cols-1">
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      )}
      {(search.cursor || page.nextCursor) && (
        <nav aria-label="Pages" className="mt-8 flex justify-between gap-4">
          {search.cursor ? (
            <Link href={pageHref(search, "")} className={link}>
              Back to the start
            </Link>
          ) : (
            <span />
          )}
          {page.nextCursor && (
            <Link href={pageHref(search, page.nextCursor)} className={link}>
              More products
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

function Loading() {
  return (
    <>
      <p role="status" className="mt-4 text-sm text-muted">
        Loading products…
      </p>
      <ul aria-hidden="true" className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="h-36 animate-pulse rounded-lg border border-border bg-foreground/5" />
        ))}
      </ul>
    </>
  );
}

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { call } from "@/lib/services/client";
import { servicesConfig } from "@/lib/services/config";
import type { Category, Page, Product } from "./types";

// What customers see of the catalog. It is the same for everybody, so answers are
// kept for a minute. Admin pages clear them after a change (CATALOG_TAG), which
// reaches this server at once and any other one within the minute.
//
// Failures throw, and so are never kept.

export const CATALOG_TAG = "catalog";
const FRESH = { stale: 60, revalidate: 60, expire: 300 };

export const hasCatalog = () => servicesConfig().products !== null;

async function get<T>(path: string) {
  return call<T>("GET", `${servicesConfig().products}/v1${path}`);
}

/** Null when the search itself is not valid, for example an edited address. */
export async function searchProducts(query: string): Promise<Page<Product> | null> {
  "use cache";
  cacheLife(FRESH);
  cacheTag(CATALOG_TAG);
  const result = await get<Page<Product>>(`/products?${query}`);
  return result.ok ? result.data : null;
}

export async function getProduct(slug: string): Promise<Product | null> {
  "use cache";
  cacheLife(FRESH);
  cacheTag(CATALOG_TAG);
  const result = await get<Product>(`/products/${encodeURIComponent(slug)}`);
  return result.ok ? result.data : null;
}

export async function getCategories(): Promise<Category[]> {
  "use cache";
  cacheLife(FRESH);
  cacheTag(CATALOG_TAG);
  const result = await get<{ items: Category[] }>("/categories");
  if (!result.ok) throw new Error(`Categories refused: ${result.code}`);
  return result.data.items;
}

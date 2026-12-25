import "server-only";
import { callAsUser, type Method } from "@/lib/services/client";
import { servicesConfig } from "@/lib/services/config";
import type { AdminProduct, Category, Page, ProductInput } from "./types";

// The catalog for staff, never from a cache. The service checks the permission.

/** Staff act as themselves, so this needs access tokens as well as the service. */
export const canManageCatalog = () => {
  const { audience, products } = servicesConfig();
  return audience !== null && products !== null;
};

const admin = <T>(method: Method, path: string, body?: object, version?: number) =>
  callAsUser<T>(method, `${servicesConfig().products}/v1/admin${path}`, {
    body,
    headers: version === undefined ? {} : { "if-match": `"${version}"` },
  });
const one = (id: string) => `/products/${encodeURIComponent(id)}`;

export type AdminCategory = Category & { position: number };
export type CategoryInput = Omit<AdminCategory, "id">;

export const listProducts = (query: string) =>
  admin<Page<AdminProduct>>("GET", `/products?${query}`);
export const getAdminProduct = (id: string) => admin<AdminProduct>("GET", one(id));
export const addProduct = (product: ProductInput) =>
  admin<AdminProduct>("POST", "/products", product);
export const changeProduct = (id: string, version: number, product: ProductInput) =>
  admin<AdminProduct>("PATCH", one(id), product, version);
export const publishProduct = (id: string, version: number, published: boolean) =>
  admin<AdminProduct>("POST", `${one(id)}/publication`, { published }, version);

export const listCategories = () => admin<{ items: AdminCategory[] }>("GET", "/categories");
export const addCategory = (category: CategoryInput) =>
  admin<AdminCategory>("POST", "/categories", category);
export const changeCategory = (id: string, category: CategoryInput) =>
  admin<AdminCategory>("PATCH", `/categories/${encodeURIComponent(id)}`, category);
export const deleteCategory = (id: string) =>
  admin<void>("DELETE", `/categories/${encodeURIComponent(id)}`);

import type { Category, Product } from "./types";

// In-repo fixture data (Phase 1E).
//
// This is static, typed sample data — NOT a mock server, API, or database.
// It exists only so the catalog/detail UI can be built and tested before the
// Product Service (a later roadmap phase) exists. When the real service
// arrives, these fixtures are removed deliberately (see roadmap Phase 4).

export const categories: Category[] = [
  { id: "cat-apparel", name: "Apparel", slug: "apparel" },
  { id: "cat-accessories", name: "Accessories", slug: "accessories" },
  { id: "cat-home", name: "Home", slug: "home" },
];

export const products: Product[] = [
  {
    id: "prod-001",
    sku: "APP-TEE-001",
    name: "Classic Cotton T-Shirt",
    slug: "classic-cotton-t-shirt",
    description:
      "A soft, breathable everyday t-shirt made from 100% combed cotton.",
    price: { amount: "19.99", currency: "USD" },
    categoryId: "cat-apparel",
    availability: "in_stock",
  },
  {
    id: "prod-002",
    sku: "ACC-CAP-002",
    name: "Six-Panel Cap",
    slug: "six-panel-cap",
    description: "An adjustable cap with a structured crown and curved brim.",
    price: { amount: "24.50", currency: "USD" },
    categoryId: "cat-accessories",
    availability: "in_stock",
  },
  {
    id: "prod-003",
    sku: "HOM-MUG-003",
    name: "Ceramic Mug",
    slug: "ceramic-mug",
    description: "A 350ml stoneware mug with a comfortable handle.",
    price: { amount: "12.00", currency: "USD" },
    categoryId: "cat-home",
    availability: "out_of_stock",
  },
  {
    id: "prod-004",
    sku: "APP-HOOD-004",
    name: "Pullover Hoodie",
    slug: "pullover-hoodie",
    description: "A midweight fleece hoodie with a lined hood and front pocket.",
    price: { amount: "49.00", currency: "USD" },
    categoryId: "cat-apparel",
    availability: "in_stock",
  },
];

// Simple synchronous fixture accessors. These are plain data lookups, not data
// fetching — no promises, no network, no caching semantics.

export function getAllProducts(): Product[] {
  return products;
}

export function getProductBySlug(slug: string): Product | undefined {
  return products.find((p) => p.slug === slug);
}

export function getCategoryById(id: string): Category | undefined {
  return categories.find((c) => c.id === id);
}

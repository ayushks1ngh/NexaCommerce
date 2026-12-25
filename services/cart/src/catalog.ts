import { Problem } from "@nexacommerce/service-kit";

// The Product Service, asked over its public API like anybody else. It decides what
// is for sale and at what price.

export type Product = {
  id: string;
  slug: string;
  name: string;
  price: { amount: string; currency: string };
  image: { url: string; alt: string } | null;
};
export type Catalog = {
  /** The products of these that are for sale. Throws CATALOG_UNAVAILABLE if it can't be asked. */
  find(ids: string[], requestId: string): Promise<Map<string, Product>>;
};

const TIMEOUT_MS = 2000;

export function productService(origin: string): Catalog {
  return {
    async find(ids, requestId) {
      if (ids.length === 0) return new Map();
      try {
        const res = await fetch(`${origin}/v1/products?limit=100&ids=${ids.join(",")}`, {
          headers: { "x-request-id": requestId },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`status ${res.status}`);
        const { items } = (await res.json()) as { items: Product[] };
        return new Map(items.map((p) => [p.id, p]));
      } catch {
        throw new Problem(503, "CATALOG_UNAVAILABLE", "Products can't be looked up right now.");
      }
    },
  };
}

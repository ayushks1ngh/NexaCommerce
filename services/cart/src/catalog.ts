import { ask, Problem } from "@nexacommerce/service-kit";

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

const unavailable = () => new Problem(503, "CATALOG_UNAVAILABLE", "Products can't be looked up right now.");

export function productService(origin: string): Catalog {
  return {
    async find(ids, requestId) {
      if (ids.length === 0) return new Map();
      const answer = await ask(`${origin}/v1/products?limit=100&ids=${ids.join(",")}`, unavailable, { requestId });
      const items = answer.ok && (answer.data as { items?: Product[] }).items;
      if (!Array.isArray(items)) throw unavailable();
      return new Map(items.map((p) => [p.id, p]));
    },
  };
}

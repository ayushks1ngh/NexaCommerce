import { ask, Problem, type Answer } from "@nexacommerce/service-kit";
import type { Address } from "./db/schema.js";

// The other services, asked as the customer: with the customer's own token, so
// that each checks for itself what this person may see.

export type Asker = { authorization: string; requestId: string };
export type Product = { id: string; sku: string; name: string; price: { amount: string; currency: string } };
export type Cart = { id: string | null; version: number; items: { productId: string; name: string; quantity: number }[] };

export type Neighbours = {
  /** The customer's lasting ID. Refuses suspended accounts. */
  customerId(asker: Asker): Promise<string>;
  address(id: string, asker: Asker): Promise<Address | null>;
  cart(asker: Asker): Promise<Cart>;
  /** Empty the cart, if it is still in this state. */
  emptyCart(version: number, asker: Asker): Promise<void>;
  /** Those of the products that are for sale. */
  products(ids: string[], requestId: string): Promise<Map<string, Product>>;
};

const unavailable = () => new Problem(503, "CHECKOUT_UNAVAILABLE", "Ordering isn't possible right now.");

export function neighbours(at: { users: string; products: string; carts: string }): Neighbours {
  const get = (url: string, asker: { authorization?: string; requestId: string }) => ask(url, unavailable, asker);
  function expect<T>(answer: Answer): T {
    if (answer.ok) return answer.data as T;
    if (answer.code === "ACCOUNT_SUSPENDED") throw new Problem(403, answer.code, "This account is suspended.");
    throw unavailable();
  }
  return {
    customerId: async (asker) => expect<{ id: string }>(await get(`${at.users}/v1/users/me`, asker)).id,
    async address(id, asker) {
      const answer = await get(`${at.users}/v1/users/me/addresses/${id}`, asker);
      if (!answer.ok && answer.code === "ADDRESS_NOT_FOUND") return null;
      const a = expect<Address>(answer);
      // Only what an address needs. Whatever else the User Service sends stays there.
      return {
        recipientName: a.recipientName, line1: a.line1, line2: a.line2, city: a.city,
        region: a.region, postalCode: a.postalCode, countryCode: a.countryCode,
      };
    },
    cart: async (asker) => expect<Cart>(await get(`${at.carts}/v1/carts/current`, asker)),
    async emptyCart(version, asker) {
      await ask(`${at.carts}/v1/carts/current`, unavailable, { ...asker, method: "DELETE", headers: { "if-match": `"${version}"` } });
    },
    async products(ids, requestId) {
      const answer = await get(`${at.products}/v1/products?limit=100&ids=${ids.join(",")}`, { requestId });
      return new Map(expect<{ items: Product[] }>(answer).items.map((p) => [p.id, p]));
    },
  };
}

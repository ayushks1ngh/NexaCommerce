import "server-only";
import { callAsUser, type Method } from "@/lib/services/client";
import { servicesConfig } from "@/lib/services/config";
import type { Money } from "@/lib/products/types";

// The Cart Service, as the signed-in person. Its contract is
// services/cart/openapi.json.

export type CartItem = {
  productId: string;
  name: string;
  /** Null when there is no page to link to. */
  slug: string | null;
  image: { url: string; alt: string } | null;
  quantity: number;
  available: boolean;
  unitPrice: Money;
  lineTotal: Money;
  previousPrice: Money | null;
};
export type Cart = {
  version: number;
  items: CartItem[];
  estimatedTotal: Money;
  /** False when prices are the ones from when the products were added. */
  current: boolean;
};

export const hasCart = () => servicesConfig().carts !== null;

type Options = { body?: object; version?: number; inAction?: boolean };

const cart = (method: Method, path = "", { version, ...options }: Options = {}) =>
  callAsUser<Cart>(method, `${servicesConfig().carts}/v1/carts/current${path}`, {
    ...options,
    headers: version === undefined ? {} : { "if-match": `"${version}"` },
  });
const item = (productId: string) => `/items/${encodeURIComponent(productId)}`;

export const getCart = (options?: { inAction: boolean }) => cart("GET", "", options);
export const setQuantity = (productId: string, quantity: number, version?: number) =>
  cart("PUT", item(productId), { body: { quantity }, version });
export const removeItem = (productId: string) => cart("DELETE", item(productId));

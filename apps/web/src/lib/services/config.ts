import { isAuthConfigured } from "@/lib/auth/config";

// Where the backend services are. Each is optional, and the pages that need a
// missing one say so. Half a configuration stops the app instead.

export type ServicesConfig = {
  /** What access tokens are for. Set when somebody can act as themselves in a service. */
  audience: string | null;
  users: string | null;
  products: string | null;
  carts: string | null;
  orders: string | null;
  stock: string | null;
};

export function servicesConfig(
  env: Record<string, string | undefined> = process.env
): ServicesConfig {
  const audience = env.AUTH0_AUDIENCE?.trim() || null;
  const origin = (url?: string) => (url?.trim() ? new URL(url.trim()).origin : null);
  const users = origin(env.USER_SERVICE_URL);
  const products = origin(env.PRODUCT_SERVICE_URL);
  const carts = origin(env.CART_SERVICE_URL);
  const orders = origin(env.ORDER_SERVICE_URL);
  const stock = origin(env.INVENTORY_SERVICE_URL);
  // These only ever act for a signed-in person.
  for (const [name, url] of Object.entries({ USER_SERVICE_URL: users, CART_SERVICE_URL: carts, ORDER_SERVICE_URL: orders })) {
    if (url && !audience) throw new Error(`${name} is set, but AUTH0_AUDIENCE is missing.`);
  }
  if (orders && !(users && products && carts)) {
    throw new Error("ORDER_SERVICE_URL needs USER_SERVICE_URL, PRODUCT_SERVICE_URL and CART_SERVICE_URL too.");
  }
  if (audience && !users && !products && !carts && !stock) {
    throw new Error("AUTH0_AUDIENCE is set, but no service: USER_SERVICE_URL, PRODUCT_SERVICE_URL, CART_SERVICE_URL or INVENTORY_SERVICE_URL.");
  }
  if (audience && !isAuthConfigured(env)) {
    throw new Error("AUTH0_AUDIENCE needs sign-in to be configured too.");
  }
  return { audience, users, products, carts, orders, stock };
}

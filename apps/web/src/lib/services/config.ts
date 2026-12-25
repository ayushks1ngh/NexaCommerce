import { isAuthConfigured } from "@/lib/auth/config";

// Where the backend services are. Each is optional, and the pages that need a
// missing one say so. Half a configuration stops the app instead.

export type ServicesConfig = {
  /** What access tokens are for. Set when somebody can act as themselves in a service. */
  audience: string | null;
  users: string | null;
  products: string | null;
};

export function servicesConfig(
  env: Record<string, string | undefined> = process.env
): ServicesConfig {
  const audience = env.AUTH0_AUDIENCE?.trim() || null;
  const origin = (url?: string) => (url?.trim() ? new URL(url.trim()).origin : null);
  const users = origin(env.USER_SERVICE_URL);
  const products = origin(env.PRODUCT_SERVICE_URL);
  if (users && !audience) {
    throw new Error("USER_SERVICE_URL is set, but AUTH0_AUDIENCE is missing.");
  }
  if (audience && !users && !products) {
    throw new Error("AUTH0_AUDIENCE is set, but no service: USER_SERVICE_URL or PRODUCT_SERVICE_URL.");
  }
  if (audience && !isAuthConfigured(env)) {
    throw new Error("AUTH0_AUDIENCE needs sign-in to be configured too.");
  }
  return { audience, users, products };
}

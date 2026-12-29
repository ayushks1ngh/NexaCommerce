import { isAuthConfigured } from "@/lib/auth/config";

// Where our API is: the gateway in front of all services (ADR-012). It is optional,
// and pages that need it say so. Half a configuration stops the app instead.

export type ApiConfig = {
  url: string | null;
  /** What access tokens are for. Set when somebody can act as themselves. */
  audience: string | null;
};

export function apiConfig(env: Record<string, string | undefined> = process.env): ApiConfig {
  const old = Object.keys(env).find((name) => /^[A-Z]+_SERVICE_URL$/.test(name) && env[name]?.trim());
  if (old) throw new Error(`${old} is no longer used. Start services/gateway and set API_URL=http://127.0.0.1:4000 instead.`);
  const audience = env.AUTH0_AUDIENCE?.trim() || null;
  const url = env.API_URL?.trim() ? `${new URL(env.API_URL.trim()).origin}/api/v1` : null;
  if (audience && !url) throw new Error("AUTH0_AUDIENCE is set, but API_URL is missing.");
  if (audience && !isAuthConfigured(env)) throw new Error("AUTH0_AUDIENCE needs sign-in to be configured too.");
  return { url, audience };
}

/** Enough for what everybody may see: the catalog, and what is in stock. */
export const hasApi = () => apiConfig().url !== null;
/** People can act as themselves: carts, orders, addresses, and staff's work. */
export const hasAccounts = () => apiConfig().audience !== null;

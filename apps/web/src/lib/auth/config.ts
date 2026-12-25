// Which auth settings are present. Without any, the storefront still runs and
// simply has no sign-in, so a fresh clone works before an Auth0 tenant exists.
// With only some, startup fails: a half-configured login is a mistake, and it
// is better found on deploy than by a customer.

const REQUIRED = [
  "AUTH0_DOMAIN",
  "AUTH0_CLIENT_ID",
  "AUTH0_CLIENT_SECRET",
  "AUTH0_SECRET",
  "APP_BASE_URL",
] as const;

export function isAuthConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length === REQUIRED.length) return false;
  if (missing.length > 0) {
    throw new Error(
      `Sign-in is only partly configured. Missing: ${missing.join(", ")}`
    );
  }
  // APP_BASE_URL is required rather than inferred, because the alternative is
  // trusting the request's Host header.
  if (!/^[0-9a-f]{64}$/i.test(env.AUTH0_SECRET!)) {
    throw new Error(
      "AUTH0_SECRET must be 64 hex characters. Create one with: openssl rand -hex 32"
    );
  }
  return true;
}

// The User Service (services/user) adds a saved profile and addresses. It is
// optional in the same way: both settings or neither.
export type UserServiceConfig = { audience: string; url: string };

export function userServiceConfig(
  env: Record<string, string | undefined> = process.env
): UserServiceConfig | null {
  const audience = env.AUTH0_AUDIENCE?.trim();
  const url = env.USER_SERVICE_URL?.trim();
  if (!audience && !url) return null;
  if (!audience || !url) {
    throw new Error(
      `The User Service is only partly configured. Missing: ${audience ? "USER_SERVICE_URL" : "AUTH0_AUDIENCE"}`
    );
  }
  if (!isAuthConfigured(env)) {
    throw new Error("The User Service needs sign-in to be configured too.");
  }
  return { audience, url: new URL(url).origin };
}

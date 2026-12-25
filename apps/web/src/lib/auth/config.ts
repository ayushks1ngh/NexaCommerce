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

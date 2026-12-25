// What the application knows about a signed-in person: a small, explicit subset
// of the identity provider's claims. `id` is Auth0's `sub`, which never
// changes; email can, so it must never be used to link records (ADR-002).

export const ROLES = ["customer", "admin"] as const;
export type Role = (typeof ROLES)[number];

export type User = {
  id: string;
  name: string;
  email?: string;
  emailVerified: boolean;
  roles: Role[];
};

// Added to the ID token by an Auth0 Action (see docs/AUTH0_SETUP.md). Auth0
// requires custom claims to be namespaced; the URL is only a name.
export const ROLES_CLAIM = "https://nexacommerce.example/roles";

type Claims = Record<string, unknown>;

/** The claims worth storing in the session cookie. Everything else is dropped. */
export function pickClaims(claims: Claims): Claims & { sub: string } {
  const { sub, name, email, email_verified } = claims;
  return {
    sub: String(sub),
    name,
    email,
    email_verified,
    [ROLES_CLAIM]: claims[ROLES_CLAIM],
  };
}

export function toUser(claims: Claims): User {
  const text = (value: unknown) =>
    typeof value === "string" && value.trim() ? value : undefined;
  const granted = claims[ROLES_CLAIM];
  const email = text(claims.email);
  return {
    id: String(claims.sub),
    name: text(claims.name) ?? email ?? "Customer",
    email,
    emailVerified: claims.email_verified === true,
    // Everyone signed in is a customer. Unknown role names grant nothing.
    roles: ROLES.filter(
      (role) =>
        role === "customer" || (Array.isArray(granted) && granted.includes(role))
    ),
  };
}

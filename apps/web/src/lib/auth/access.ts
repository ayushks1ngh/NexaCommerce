import type { Role, User } from "./user";

// Which paths need a signed-in user, and with which role. The proxy uses this
// to answer with a real redirect or 403: by the time a page runs its own check,
// Next has already sent status 200 with the static shell. The page's check
// (session.ts) stays, because a path pattern is easy to get wrong.

const PROTECTED: { path: string; role: Role }[] = [
  { path: "/account", role: "customer" },
  { path: "/cart", role: "customer" },
  { path: "/checkout", role: "customer" },
  { path: "/orders", role: "customer" },
  { path: "/admin", role: "admin" },
];

export function checkAccess(
  pathname: string,
  user: User | null
): "allowed" | "sign-in" | "forbidden" {
  const rule = PROTECTED.find(
    ({ path }) => pathname === path || pathname.startsWith(`${path}/`)
  );
  if (!rule) return "allowed";
  if (!user) return "sign-in";
  return user.roles.includes(rule.role) ? "allowed" : "forbidden";
}

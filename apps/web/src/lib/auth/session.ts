import "server-only";
import { cache } from "react";
import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { auth0 } from "./auth0";
import { toUser, type Role, type User } from "./user";

// The one place pages ask "who is this?". Hiding a link is only a courtesy;
// these functions deny access, so call them where the data is read. The proxy
// checks first (access.ts) so that refusals also get the right HTTP status.

/** The signed-in user, or null. */
export const getUser = cache(async (): Promise<User | null> => {
  // Always decide per request. Otherwise a build made without the auth settings
  // would prerender "signed out" for good.
  await connection();
  const session = await auth0?.getSession();
  return session ? toUser(session.user) : null;
});

/** The signed-in user. Anyone else is sent to sign in, then back to `returnTo`. */
export async function requireUser(returnTo: string): Promise<User> {
  const user = await getUser();
  if (user) return user;
  redirect(
    auth0
      ? `/auth/login?returnTo=${encodeURIComponent(returnTo)}`
      : "/sign-in-error"
  );
}

/** A signed-in user with `role`. Others get the 403 page. */
export async function requireRole(role: Role, returnTo: string): Promise<User> {
  const user = await requireUser(returnTo);
  if (!user.roles.includes(role)) forbidden();
  return user;
}

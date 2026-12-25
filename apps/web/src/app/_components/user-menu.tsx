import type { User } from "@/lib/auth/user";
import { NavLink } from "./nav-link";

// Account links in the header. Sign-in and sign-out are plain <a> elements, not
// <Link>: they leave the app for Auth0, and prefetching them would start a
// login, or end the session, because a link was merely on screen.

type UserMenuProps = { user: User | null; canSignIn: boolean; hasCart?: boolean };

const link = "text-zinc-600 hover:text-foreground dark:text-zinc-400";

export function UserMenu({ user, canSignIn, hasCart }: UserMenuProps) {
  if (!user) {
    return canSignIn ? (
      <li>
        <a href="/auth/login" className={link}>
          Sign in
        </a>
      </li>
    ) : null;
  }
  return (
    <>
      {hasCart && (
        <li>
          <NavLink href="/cart">Cart</NavLink>
        </li>
      )}
      {user.roles.includes("admin") && (
        <li>
          <NavLink href="/admin">Admin</NavLink>
        </li>
      )}
      <li>
        <NavLink href="/account">Account</NavLink>
      </li>
      <li>
        <a href="/auth/logout" className={link}>
          Sign out
        </a>
      </li>
    </>
  );
}

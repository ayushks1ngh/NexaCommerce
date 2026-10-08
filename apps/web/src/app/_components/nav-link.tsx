"use client";

// This is a CLIENT component (note the "use client" directive above).
// It is a client component for exactly one reason: it needs to know the
// current URL to mark the active navigation link, and `usePathname` is a
// client-only hook (it reads browser routing state). Everything else in the
// application shell (layout, header, main, footer) stays a SERVER component.
//
// This is the "client island inside a server shell" pattern: push the client
// boundary down to the smallest leaf that genuinely needs interactivity or
// browser APIs, so the rest of the tree keeps the security and performance
// benefits of server rendering.

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavLinkProps = {
  href: string;
  children: React.ReactNode;
};

export function NavLink({ href, children }: NavLinkProps) {
  const pathname = usePathname();

  // Active when the path matches exactly, or (for non-root links) when the
  // current path is nested under the link's href (e.g. /products/123 → Products).
  const isActive =
    pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

  return (
    <Link
      href={href}
      // aria-current="page" tells assistive technology which link represents
      // the current page — an accessibility win as well as a visual one.
      aria-current={isActive ? "page" : undefined}
      className={
        isActive
          ? "font-semibold underline underline-offset-4"
          : "text-zinc-600 hover:text-foreground dark:text-zinc-400"
      }
    >
      {children}
    </Link>
  );
}

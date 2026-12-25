import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Admin" };

// Everything here depends on who is asking, so there is no shell to show early.
export const instant = false;

export default async function AdminPage() {
  const user = await requireRole("admin", "/admin");

  return (
    <section aria-labelledby="admin-heading" className="max-w-xl">
      <h1 id="admin-heading" className="text-3xl font-semibold tracking-tight">
        Admin
      </h1>
      <p className="mt-4 text-muted">Signed in as {user.name}.</p>
      <ul className="mt-6 grid gap-3">
        <li>
          <Link href="/admin/products" className="underline underline-offset-4">
            Products
          </Link>
        </li>
        <li>
          <Link href="/admin/categories" className="underline underline-offset-4">
            Categories
          </Link>
        </li>
        <li>
          <Link href="/admin/orders" className="underline underline-offset-4">
            Orders
          </Link>
        </li>
      </ul>
    </section>
  );
}

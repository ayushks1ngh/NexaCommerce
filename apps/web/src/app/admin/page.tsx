import type { Metadata } from "next";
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
      <p className="mt-4 text-muted">
        Signed in as {user.name}. Catalog and order tools arrive with the
        Product and Order services.
      </p>
    </section>
  );
}

import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Your account" };

// Everything here depends on who is asking, so there is no shell to show early.
export const instant = false;

export default async function AccountPage() {
  const user = await requireUser("/account");

  return (
    <section aria-labelledby="account-heading" className="max-w-xl">
      <h1
        id="account-heading"
        className="text-3xl font-semibold tracking-tight"
      >
        Your account
      </h1>
      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
        <dt className="text-muted">Name</dt>
        <dd>{user.name}</dd>
        {user.email && (
          <>
            <dt className="text-muted">Email</dt>
            <dd>
              {user.email}
              {!user.emailVerified && " (not verified)"}
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { hasNotifications, listNotifications } from "@/lib/notifications/client";
import { hasOrders } from "@/lib/orders/client";
import { unlessDown } from "@/lib/services/client";
import { getAddresses, getProfile, hasUserService } from "@/lib/users/client";
import { AddressCard } from "./_components/address-card";
import { NameForm } from "./_components/name-form";

export const metadata: Metadata = { title: "Your account" };

// Everything here depends on who is asking, so there is no shell to show early.
export const instant = false;

export default async function AccountPage() {
  const user = await requireUser("/account");

  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Your account</h1>
      <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
        <dt className="text-muted">Name</dt>
        <dd className="min-w-0 break-words">{user.name}</dd>
        {user.email && (
          <>
            <dt className="text-muted">Email</dt>
            <dd className="min-w-0 break-words">
              {user.email}
              {!user.emailVerified && " (not verified)"}
            </dd>
          </>
        )}
      </dl>
      {hasOrders() && (
        <p className="mt-6 text-sm">
          <Link href="/orders" className="underline underline-offset-4">
            Your orders
          </Link>
        </p>
      )}
      {hasNotifications() && (
        <p className="mt-3 text-sm">
          <Link href="/account/messages" className="underline underline-offset-4">
            Messages
            <Suspense>
              <Unread />
            </Suspense>
          </Link>
        </p>
      )}
      {hasUserService() && <Saved />}
    </div>
  );
}

/** How many are new. If that isn't known, the link is enough. */
async function Unread() {
  const result = await unlessDown(() => listNotifications("limit=1"));
  return result?.ok && result.data.unread > 0 ? ` (${result.data.unread} new)` : null;
}

/** What the User Service keeps. Without it, the rest of the page still works. */
async function Saved() {
  const saved = await load();
  if (typeof saved === "string") {
    return (
      <p role="status" className="mt-10 rounded-md border border-border p-4 text-sm">
        {saved}
      </p>
    );
  }
  const { profile, addresses } = saved;
  return (
    <>
      <section aria-labelledby="profile-heading" className="mt-10">
        <h2 id="profile-heading" className="text-xl font-semibold">
          Profile
        </h2>
        <NameForm name={profile.displayName ?? ""} />
      </section>
      <section aria-labelledby="addresses-heading" className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="addresses-heading" className="text-xl font-semibold">
            Addresses
          </h2>
          <Link href="/account/addresses/new" className="text-sm underline underline-offset-4">
            Add an address
          </Link>
        </div>
        {addresses.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            Nothing saved yet. Add an address to have it ready at checkout.
          </p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {addresses.map((address) => (
              <li key={address.id}>
                <AddressCard address={address} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

async function load() {
  // The profile first: the service creates it on the first visit.
  const loaded = await unlessDown(async () => ({
    profile: await getProfile(),
    addresses: await getAddresses(),
  }));
  if (!loaded) return "Your saved details can't be shown right now. Please try again in a moment.";
  const { profile, addresses } = loaded;
  if (!profile.ok || !addresses.ok) {
    return "This account is suspended, so your saved details aren't available. Please contact support.";
  }
  return { profile: profile.data, addresses: addresses.data.items };
}

import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "@/app/_components/action-button";
import { requireUser } from "@/lib/auth/session";
import { formatTime } from "@/lib/format";
import { listNotifications } from "@/lib/notifications/client";
import type { Kind } from "@/lib/notifications/types";
import { unlessDown } from "@/lib/services/client";
import { hasAccounts } from "@/lib/services/config";
import { markAsRead } from "./actions";

export const metadata: Metadata = { title: "Messages" };
export const instant = false;

const link = "underline underline-offset-4";

const SAYS: Record<Kind, string> = {
  order_confirmed: "is confirmed. Thank you!",
  order_payment_failed: "wasn't placed, because the payment was declined.",
  order_shipped: "is on its way.",
  order_delivered: "was delivered.",
};

export default async function MessagesPage({ searchParams }: PageProps<"/account/messages">) {
  await requireUser("/account/messages");
  const { cursor } = await searchParams;
  const query = new URLSearchParams(typeof cursor === "string" ? { cursor } : {});
  const result = hasAccounts() ? await unlessDown(() => listNotifications(query.toString())) : null;
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight">Messages</h1>
      {!result ? (
        <p role="status" className="mt-6 text-muted">
          Your messages can&apos;t be shown right now. Please try again in a moment.
        </p>
      ) : !result.ok || result.data.items.length === 0 ? (
        <p className="mt-6 text-muted">There is nothing here yet. We&apos;ll tell you here when something happens to an order.</p>
      ) : (
        <Messages {...result.data} />
      )}
    </div>
  );
}

type List = Extract<Awaited<ReturnType<typeof listNotifications>>, { ok: true }>["data"];

function Messages({ items, page }: List) {
  const unread = items.filter((m) => !m.read).map((m) => m.id);
  return (
    <>
      <ul className="mt-6 divide-y divide-border border-y border-border">
        {items.map((message) => (
          <li key={message.id} className="py-4">
            <p className={message.read ? "" : "font-semibold"}>
              {!message.read && <span className="mr-2 rounded border border-border px-1.5 py-0.5 text-xs">New</span>}
              Your order{" "}
              <Link href={`/orders/${message.orderId}`} className={link}>
                {message.orderReference}
              </Link>{" "}
              {SAYS[message.kind]}
            </p>
            <p className="mt-1 text-sm text-muted">
              <time dateTime={message.at}>{formatTime(message.at)}</time>
            </p>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap items-center gap-6 text-sm">
        {unread.length > 0 && <ActionButton action={markAsRead.bind(null, unread)}>Mark as read</ActionButton>}
        {page.hasMore && (
          <Link href={`/account/messages?cursor=${page.nextCursor}`} className={link}>
            Older messages
          </Link>
        )}
      </div>
    </>
  );
}

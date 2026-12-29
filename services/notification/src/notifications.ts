import type { Event, EventType } from "@nexacommerce/service-kit/messaging";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { notifications, type Kind } from "./db/schema.js";

const KIND: Record<EventType, Kind> = {
  "order.confirmed.v1": "order_confirmed",
  "order.payment_failed.v1": "order_payment_failed",
  "order.shipped.v1": "order_shipped",
  "order.delivered.v1": "order_delivered",
};

/** Safe to repeat, and in any sequence: each event is a message of its own. */
export async function store(db: Db, { id, type, time, data }: Event) {
  await db
    .insert(notifications)
    .values({ id, customerId: data.customerId, kind: KIND[type], orderId: data.orderId, orderReference: data.reference, at: new Date(time) })
    .onConflictDoNothing();
}

/** The latest first. The cursor is the last one's ID; its place is looked up. */
export async function list(db: Db, customerId: string, { limit = 20, cursor }: { limit?: number; cursor?: string }) {
  const mine = eq(notifications.customerId, customerId);
  const [rows, [count]] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(and(mine, cursor ? sql`(${notifications.at}, ${notifications.id}) < (select n.at, n.id from notifications n where n.id = ${cursor} and n.customer_id = ${customerId})` : undefined))
      .orderBy(desc(notifications.at), desc(notifications.id))
      .limit(limit + 1),
    db.select({ unread: sql<number>`count(*)::int` }).from(notifications).where(and(mine, isNull(notifications.readAt))),
  ]);
  const shown = rows.slice(0, limit);
  const hasMore = rows.length > limit;
  return { items: shown, unread: count!.unread, page: { hasMore, nextCursor: hasMore ? shown.at(-1)!.id : null } };
}

/** Only those named: one that arrived a moment ago hasn't been seen. */
export async function markRead(db: Db, customerId: string, ids: string[]) {
  await db
    .update(notifications)
    .set({ readAt: sql`now()` })
    .where(and(eq(notifications.customerId, customerId), inArray(notifications.id, ids), isNull(notifications.readAt)));
}

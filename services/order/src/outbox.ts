import { isEvent, newEvent, type Event, type EventType } from "@nexacommerce/service-kit/messaging";
import { and, asc, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { outbox, type Order, type Status } from "./db/schema.js";

// Telling the other services. The database and the broker can't be changed in one
// step, so the event is first written down with the change itself, and sent from
// there. If anything breaks in between, it is sent again: twice at worst, never not
// at all.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const TYPES: Partial<Record<Status, EventType>> = {
  confirmed: "order.confirmed.v1",
  payment_failed: "order.payment_failed.v1",
  shipped: "order.shipped.v1",
  delivered: "order.delivered.v1",
};

/** Write down what just happened to the order, in the same transaction. */
export async function record(tx: Tx, order: Order, requestId: string | null) {
  const type = TYPES[order.status];
  if (!type) return;
  const event = newEvent("/services/order", type, {
    orderId: order.id, orderVersion: order.version, reference: order.reference, customerId: order.customerId,
    total: { amount: order.total, currency: order.currency },
  }, requestId);
  // Better to fail here than to send what nobody can read.
  if (!isEvent(event)) throw new Error(`Not a valid event: ${type}`);
  await tx.insert(outbox).values({ id: event.id, event });
}

/** Send what is waiting, the oldest first. `publish` returns the IDs that arrived. */
export async function sendWaiting(db: Db, publish: (events: Event[]) => Promise<string[]>): Promise<number> {
  return db.transaction(async (tx) => {
    // One copy of the service at a time, which keeps the sequence.
    const [turn] = await tx.execute<{ mine: boolean }>(sql`select pg_try_advisory_xact_lock(hashtext('outbox')) as mine`);
    if (!turn!.mine) return 0;
    const waiting = await tx.select({ event: outbox.event }).from(outbox).where(isNull(outbox.sentAt)).orderBy(asc(outbox.position)).limit(100);
    if (waiting.length === 0) return 0;
    const sent = await publish(waiting.map((w) => w.event));
    if (sent.length > 0) await tx.update(outbox).set({ sentAt: sql`now()` }).where(inArray(outbox.id, sent));
    return sent.length;
  });
}

/** How many are waiting, and for how long the oldest has been. */
export async function backlog(db: Db) {
  const [found] = await db
    .select({
      waiting: sql<number>`count(*)::int`,
      oldestSeconds: sql<number>`coalesce(extract(epoch from now() - min(${outbox.createdAt})), 0)::int`,
    })
    .from(outbox)
    .where(isNull(outbox.sentAt));
  return found!;
}

/** Sent events are kept for a while, to see what was sent or to send it again. */
export async function deleteOldEvents(db: Db, days: number): Promise<number> {
  const gone = await db
    .delete(outbox)
    .where(and(isNotNull(outbox.sentAt), lt(outbox.sentAt, sql`now() - make_interval(days => ${days})`)))
    .returning({ id: outbox.id });
  return gone.length;
}

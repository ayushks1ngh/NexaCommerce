import { Problem } from "@nexacommerce/service-kit";
import { and, asc, desc, eq, getTableColumns, inArray, lt, sql, type SQL } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { events, items, orders, type Order, type OrderEvent, type OrderItem, type Status } from "./db/schema.js";
import { record } from "./outbox.js";
import type { Outcome, Payments } from "./payments.js";
import type { AdminSearch } from "./schemas.js";
import type { Stock } from "./stock.js";

export type FullOrder = Order & { items: OrderItem[]; events: OrderEvent[] };

/** What staff can do. Payment statuses follow from the payment alone. */
const NEXT: Record<Status, Status[]> = {
  pending_payment: [],
  payment_failed: [],
  confirmed: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
};
export const nextStatuses = (status: Status) => NEXT[status];

const notFound = () => new Problem(404, "ORDER_NOT_FOUND", "There is no such order.");

/** With `owner`, somebody else's order is the same as none. */
export async function getOrder(db: Db, id: string, owner?: string): Promise<FullOrder> {
  const [order] = await db.select().from(orders).where(and(eq(orders.id, id), owner === undefined ? undefined : eq(orders.owner, owner)));
  if (!order) throw notFound();
  const [lines, timeline] = await Promise.all([
    db.select().from(items).where(eq(items.orderId, id)).orderBy(asc(items.position)),
    db.select().from(events).where(eq(events.orderId, id)).orderBy(asc(events.version)),
  ]);
  return { ...order, items: lines, events: timeline };
}

type Search = Pick<AdminSearch, "limit" | "cursor">;
/** Newest first. The cursor is the last order's ID; its place is looked up. */
async function list(db: Db, filter: (SQL | undefined)[], { limit = 20, cursor }: Search) {
  const rows = await db
    .select({
      ...getTableColumns(orders),
      itemCount: sql<number>`(select sum(quantity)::int from ${items} where ${items.orderId} = ${orders.id})`,
    })
    .from(orders)
    .where(
      and(
        ...filter,
        cursor
          ? sql`(${orders.createdAt}, ${orders.id}) < (select o.created_at, o.id from orders o where o.id = ${cursor})`
          : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit + 1);
  const shown = rows.slice(0, limit);
  const hasMore = rows.length > limit;
  return { items: shown, page: { hasMore, nextCursor: hasMore ? shown.at(-1)!.id : null } };
}

export const listOwn = (db: Db, owner: string, search: Search) => list(db, [eq(orders.owner, owner)], search);
export const listAll = (db: Db, s: AdminSearch) =>
  list(
    db,
    [
      s.reference ? eq(orders.reference, s.reference.trim().toUpperCase()) : undefined,
      s.status ? eq(orders.status, s.status) : undefined,
    ],
    s,
  );

/**
 * Change the status if it is still `from`, write it down, and leave word for the other
 * services: all of it or nothing. False if the status was a different one.
 */
async function move(db: Db, id: string, from: Status, to: Status, actor: string | null, requestId: string | null): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [moved] = await tx
      .update(orders)
      .set({ status: to, version: sql`${orders.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(orders.id, id), eq(orders.status, from)))
      .returning();
    if (moved) {
      await tx.insert(events).values({ orderId: id, version: moved.version, status: to, actor });
      await record(tx, moved, requestId);
    }
    return moved !== undefined;
  });
}

/** `requestId`: the request it belongs to, or null when nobody is waiting. */
export const recordPayment = (db: Db, id: string, outcome: Outcome, requestId: string | null) =>
  move(db, id, "pending_payment", outcome === "approved" ? "confirmed" : "payment_failed", null, requestId);

export async function transition(db: Db, id: string, to: "shipped" | "delivered", actor: string, requestId: string | null): Promise<void> {
  const { status } = await getOrder(db, id);
  if (NEXT[status].includes(to) && (await move(db, id, status, to, actor, requestId))) return;
  // Done already: a repeated request, or a colleague who was faster.
  if ((await getOrder(db, id)).status !== to) {
    throw new Problem(409, "NOT_POSSIBLE", `An order that is ${status.replace("_", " ")} can't become ${to}.`);
  }
}

/**
 * Orders whose payment was never answered, or that a crash left behind: ask the
 * provider what became of them. `olderThan` leaves out those still being paid.
 */
export async function settlePending(db: Db, payments: Payments, olderThan: number, failed: (orderId: string) => void): Promise<number> {
  const open = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "pending_payment"), lt(orders.createdAt, sql`now() - make_interval(secs => ${olderThan})`)))
    .orderBy(asc(orders.createdAt))
    .limit(100);
  let settled = 0;
  for (const { id } of open) {
    // One that still can't be answered must not hold up the others.
    try {
      if (await recordPayment(db, id, await payments.settle(id), null)) settled++;
    } catch {
      failed(id);
    }
  }
  return settled;
}

/**
 * Stock that is still held although ordering is long over: sell it, give it back, or
 * leave it if the payment is open. The Inventory Service can't decide this by itself.
 * If it let go after some time, a slow payment could lose what it has paid for.
 */
export async function settleStock(db: Db, stock: Stock, olderThan: number, failed: (orderId: string) => void): Promise<number> {
  const ids = await stock.heldFor(olderThan);
  if (ids.length === 0) return 0;
  const found = await db.select({ id: orders.id, status: orders.status }).from(orders).where(inArray(orders.id, ids));
  const statuses = new Map(found.map((o) => [o.id, o.status]));
  let settled = 0;
  for (const id of ids) {
    const status = statuses.get(id);
    if (status === "pending_payment") continue;
    const forNothing = status === undefined || status === "payment_failed";
    await (forNothing ? stock.giveBack(id) : stock.sell(id)).then(() => settled++, () => failed(id));
  }
  return settled;
}

import { Problem } from "@nexacommerce/service-kit";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { movements, reservationItems, reservations, stock } from "./db/schema.js";
import { levels } from "./stock.js";

// Stock for an order: held while it is being paid, then taken (commit) or given back
// (release). Each can be repeated safely.
//
// Everything locks in the same sequence, the reservation first and then its products
// by ID. Two orders for the same products therefore wait for each other, and never
// both at once.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Wanted = { productId: string; quantity: number };

const closed = () => new Problem(409, "RESERVATION_CLOSED", "This reservation has been used already.");

async function lockStock(tx: Tx, wanted: Wanted[]) {
  const ids = wanted.map((w) => w.productId);
  await tx.select({ id: stock.productId }).from(stock).where(inArray(stock.productId, ids)).orderBy(asc(stock.productId)).for("update");
}

/** Refuse unless all of it is available. An order is never filled in part. */
async function requireStock(tx: Tx, wanted: Wanted[]) {
  const now = await levels(tx, wanted.map((w) => w.productId));
  const short = now.filter((level, i) => level.available < wanted[i]!.quantity);
  if (short.length > 0) {
    throw new Problem(409, "OUT_OF_STOCK", "There isn't enough of everything.",
      short.map((s) => ({ field: s.productId, code: "OUT_OF_STOCK", message: `Available: ${s.available}` })));
  }
}

const itemsOf = (tx: Tx, id: string) =>
  tx.select({ productId: reservationItems.productId, quantity: reservationItems.quantity })
    .from(reservationItems).where(eq(reservationItems.reservationId, id)).orderBy(asc(reservationItems.productId));

/** Add `by` times the reserved quantities to the columns. */
async function book(tx: Tx, id: string, by: { onHand?: -1; reserved?: 1 | -1 }) {
  return tx
    .update(stock)
    .set({
      onHand: sql`${stock.onHand} + ${by.onHand ?? 0} * ${reservationItems.quantity}`,
      reserved: sql`${stock.reserved} + ${by.reserved ?? 0} * ${reservationItems.quantity}`,
      updatedAt: sql`now()`,
    })
    .from(reservationItems)
    .where(and(eq(reservationItems.reservationId, id), eq(reservationItems.productId, stock.productId)))
    .returning({ productId: stock.productId, onHand: stock.onHand, quantity: reservationItems.quantity });
}

export async function hold(db: Db, id: string, items: Wanted[]) {
  const wanted = items.toSorted((a, b) => (a.productId < b.productId ? -1 : 1));
  if (new Set(wanted.map((w) => w.productId)).size < wanted.length) {
    throw new Problem(422, "VALIDATION_ERROR", "Each product can be listed once.");
  }
  await db.transaction(async (tx) => {
    const isNew = (await tx.insert(reservations).values({ id }).onConflictDoNothing().returning()).length > 0;
    if (!isNew) {
      const [found] = await tx.select().from(reservations).where(eq(reservations.id, id)).for("update");
      if (found!.status === "committed") throw closed();
      if (found!.status === "held") {
        if (JSON.stringify(await itemsOf(tx, id)) === JSON.stringify(wanted.map(({ productId, quantity }) => ({ productId, quantity })))) return;
        throw new Problem(409, "RESERVATION_DIFFERS", "This reservation is for something else.");
      }
      // Given back earlier, wanted again.
      await tx.delete(reservationItems).where(eq(reservationItems.reservationId, id));
      await tx.update(reservations).set({ status: "held", heldAt: sql`now()`, updatedAt: sql`now()` }).where(eq(reservations.id, id));
    }
    await lockStock(tx, wanted);
    await requireStock(tx, wanted);
    await tx.insert(reservationItems).values(wanted.map((w) => ({ ...w, reservationId: id })));
    await book(tx, id, { reserved: 1 });
  });
}

export const commit = (db: Db, id: string) => finish(db, id, "committed");
export const release = (db: Db, id: string) => finish(db, id, "released");

async function finish(db: Db, id: string, to: "committed" | "released") {
  await db.transaction(async (tx) => {
    const [found] = await tx.select().from(reservations).where(eq(reservations.id, id)).for("update");
    if (!found) throw new Problem(404, "RESERVATION_NOT_FOUND", "There is no such reservation.");
    if (found.status === to) return;
    if (found.status === "committed") throw closed();
    const wanted = await itemsOf(tx, id);
    await lockStock(tx, wanted);
    if (to === "released") {
      await book(tx, id, { reserved: -1 });
    } else {
      // Paid after the stock was given back: only if it is still there.
      if (found.status === "released") await requireStock(tx, wanted);
      const taken = await book(tx, id, found.status === "held" ? { onHand: -1, reserved: -1 } : { onHand: -1 });
      await tx.insert(movements).values(
        taken.map((t) => ({ productId: t.productId, change: -t.quantity, onHand: t.onHand, reason: "sold" as const, reservationId: id })),
      );
    }
    await tx.update(reservations).set({ status: to, updatedAt: sql`now()` }).where(eq(reservations.id, id));
  });
}

/** Held for longer than ordering takes, the oldest first. The Order Service knows what became of them. */
export async function overdue(db: Db, seconds: number) {
  const rows = await db
    .select({ id: reservations.id })
    .from(reservations)
    .where(and(eq(reservations.status, "held"), sql`${reservations.heldAt} < now() - make_interval(secs => ${seconds})`))
    .orderBy(asc(reservations.heldAt))
    .limit(1000);
  return rows.map((r) => r.id);
}

import { Problem } from "@nexacommerce/service-kit";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { addresses, users, type Address } from "./db/schema.js";
import type { AddressChanges, NewAddress } from "./schemas.js";

// Rules: whoever has addresses has exactly one default, and at most MAX_ADDRESSES.
// Both span several rows, so changes to one person's addresses take turns: each
// first locks that person's row.
//
// Every query names the owner. An address of somebody else is "not found", so
// that nobody can find out which IDs exist.

export const MAX_ADDRESSES = 20;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const notFound = () => new Problem(404, "ADDRESS_NOT_FOUND", "There is no such address.");
const owned = (userId: string, id: string) => and(eq(addresses.userId, userId), eq(addresses.id, id));

function inTurn<T>(db: Db, userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
    return work(tx);
  });
}

const clearDefault = (tx: Tx, userId: string) =>
  tx.update(addresses).set({ isDefault: false }).where(and(eq(addresses.userId, userId), eq(addresses.isDefault, true)));

/** Without spaces around the text. */
function tidy<T extends object>(fields: T): T {
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]),
  ) as T;
}

/** The default first, then the newest. */
export function listAddresses(db: Db, userId: string): Promise<Address[]> {
  return db
    .select()
    .from(addresses)
    .where(eq(addresses.userId, userId))
    .orderBy(desc(addresses.isDefault), desc(addresses.createdAt), asc(addresses.id));
}

export async function getAddress(db: Db, userId: string, id: string): Promise<Address> {
  const [address] = await db.select().from(addresses).where(owned(userId, id));
  if (!address) throw notFound();
  return address;
}

export function addAddress(db: Db, userId: string, fields: NewAddress): Promise<Address> {
  return inTurn(db, userId, async (tx) => {
    const [{ count } = { count: 0 }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(addresses)
      .where(eq(addresses.userId, userId));
    if (count >= MAX_ADDRESSES) {
      throw new Problem(409, "ADDRESS_LIMIT", `You can save up to ${MAX_ADDRESSES} addresses.`);
    }
    if (fields.isDefault) await clearDefault(tx, userId);
    const isDefault = fields.isDefault ?? count === 0;
    const [address] = await tx.insert(addresses).values({ ...tidy(fields), userId, isDefault }).returning();
    return address!;
  });
}

export function changeAddress(db: Db, userId: string, id: string, changes: AddressChanges): Promise<Address> {
  return inTurn(db, userId, async (tx) => {
    if (changes.isDefault) await clearDefault(tx, userId);
    const [address] = await tx
      .update(addresses)
      .set({ ...tidy(changes), updatedAt: new Date() })
      .where(owned(userId, id))
      .returning();
    if (!address) throw notFound(); // and the old default is back, with the rest of the transaction
    return address;
  });
}

export function removeAddress(db: Db, userId: string, id: string): Promise<void> {
  return inTurn(db, userId, async (tx) => {
    const [removed] = await tx.delete(addresses).where(owned(userId, id)).returning();
    if (!removed) throw notFound();
    if (!removed.isDefault) return;
    const [next] = await tx
      .select({ id: addresses.id })
      .from(addresses)
      .where(eq(addresses.userId, userId))
      .orderBy(desc(addresses.createdAt))
      .limit(1);
    if (next) await tx.update(addresses).set({ isDefault: true }).where(eq(addresses.id, next.id));
  });
}

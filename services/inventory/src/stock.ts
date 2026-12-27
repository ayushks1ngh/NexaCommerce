import { Problem } from "@nexacommerce/service-kit";
import { desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { movements, stock } from "./db/schema.js";
import type { Adjustment } from "./schemas.js";

export type Level = { productId: string; onHand: number; reserved: number; available: number };

/** One for each ID, in their order. Never heard of means none. */
export async function levels(db: Pick<Db, "select">, ids: string[]): Promise<Level[]> {
  const rows = ids.length > 0 ? await db.select().from(stock).where(inArray(stock.productId, ids)) : [];
  const known = new Map(rows.map((r) => [r.productId, r]));
  return ids.map((productId) => {
    const { onHand, reserved } = known.get(productId) ?? { onHand: 0, reserved: 0 };
    return { productId, onHand, reserved, available: onHand - reserved };
  });
}

const RECENT = 20;

export async function stockOf(db: Db, productId: string) {
  const [[level], recent] = await Promise.all([
    levels(db, [productId]),
    db.select().from(movements).where(eq(movements.productId, productId)).orderBy(desc(movements.at), movements.id).limit(RECENT),
  ]);
  return { ...level!, movements: recent };
}

/** Add or take away. The key makes a repeated request count once. */
export async function adjust(db: Db, productId: string, { change, reason, ...rest }: Adjustment, actor: string, requestKey: string) {
  const note = rest.note ?? null;
  await db.transaction(async (tx) => {
    await tx.insert(stock).values({ productId }).onConflictDoNothing();
    // Everyone who changes this product waits here for their turn.
    const [now] = await tx.select().from(stock).where(eq(stock.productId, productId)).for("update");
    const [earlier] = await tx.select().from(movements).where(eq(movements.requestKey, requestKey));
    if (earlier) {
      const same = earlier.productId === productId && earlier.change === change && earlier.reason === reason && earlier.note === note && earlier.actor === actor;
      if (!same) throw new Problem(409, "KEY_REUSED", "This Idempotency-Key belongs to a different change.");
      return;
    }
    const onHand = now!.onHand + change;
    if (onHand < now!.reserved) {
      throw new Problem(409, "NOT_ENOUGH_STOCK", `Only ${now!.onHand - now!.reserved} can be taken away. The others are promised to orders.`);
    }
    if (onHand > 1_000_000) throw new Problem(409, "TOO_MUCH_STOCK", "A product can have at most 1,000,000.");
    await tx.update(stock).set({ onHand, updatedAt: sql`now()` }).where(eq(stock.productId, productId));
    await tx.insert(movements).values({ productId, change, onHand, reason, note, actor, requestKey });
  });
}

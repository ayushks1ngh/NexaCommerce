import { Problem, sum, times } from "@nexacommerce/service-kit";
import { and, count, desc, eq, gt, lte, sql } from "drizzle-orm";
import type { Catalog, Product } from "./catalog.js";
import type { Db } from "./db/client.js";
import { carts, items, type Item } from "./db/schema.js";
import { MAX_ITEMS } from "./schemas.js";

export const KEEP_DAYS = 90;
const CURRENCY = "USD";
const tooOld = sql`now() - make_interval(days => ${KEEP_DAYS})`;
const money = (amount: string) => ({ amount, currency: CURRENCY });

type Change = { owner: string; version?: number; requestId: string };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export async function readCart(db: Db, catalog: Catalog, owner: string, requestId: string) {
  // One statement, so version and items belong together.
  const rows = await db
    .select({ id: carts.id, version: carts.version, item: items })
    .from(carts)
    .leftJoin(items, eq(items.cartId, carts.id))
    .where(and(eq(carts.owner, owner), gt(carts.updatedAt, tooOld)))
    .orderBy(desc(items.addedAt), items.productId);
  const inCart = rows.flatMap(({ item }) => item ?? []);
  const products = await catalog.find(inCart.map((i) => i.productId), requestId).catch(() => null);
  const shown = inCart.map((item) => show(item, products));
  return {
    id: rows[0]?.id ?? null,
    version: rows[0]?.version ?? 0,
    items: shown,
    estimatedTotal: money(sum(shown.filter((i) => i.available).map((i) => i.lineTotal.amount))),
    current: products !== null,
  };
}

function show(item: Item, products: Map<string, Product> | null) {
  const product = products?.get(item.productId);
  const price = product?.price.amount ?? item.seenPrice;
  return {
    productId: item.productId,
    name: product?.name ?? item.seenName,
    slug: product?.slug ?? null,
    image: product?.image ?? null,
    quantity: item.quantity,
    // Not knowing is not the same as "no longer for sale".
    available: products === null || product !== undefined,
    unitPrice: money(price),
    lineTotal: money(times(price, item.quantity)),
    previousPrice: price === item.seenPrice ? null : money(item.seenPrice),
    addedAt: item.addedAt.toISOString(),
  };
}

/**
 * Put `quantity` of a product in the cart, however many were there. Sending the
 * same request twice therefore changes nothing the second time.
 */
export async function setQuantity(db: Db, catalog: Catalog, productId: string, quantity: number, change: Change) {
  // Asked before the transaction: a slow answer must not keep the cart locked.
  const product = await catalog.find([productId], change.requestId).then(
    (found) => found.get(productId) ?? null,
    (error: Problem) => error,
  );
  if (product === null) throw new Problem(409, "PRODUCT_UNAVAILABLE", "This product isn't for sale.");

  await inCart(db, change, async (tx, cartId) => {
    const line = and(eq(items.cartId, cartId), eq(items.productId, productId));
    const seen = product instanceof Problem ? {} : { seenName: product.name, seenPrice: product.price.amount };
    const changed = await tx.update(items).set({ quantity, ...seen }).where(line).returning({ id: items.productId });
    if (changed.length > 0) return;
    // More or less of what is already there works during an outage. Something new
    // doesn't: nobody can say whether it exists.
    if (product instanceof Problem) throw product;
    const [{ n }] = (await tx.select({ n: count() }).from(items).where(eq(items.cartId, cartId))) as [{ n: number }];
    if (n >= MAX_ITEMS) throw new Problem(409, "CART_FULL", `A cart holds at most ${MAX_ITEMS} different products.`);
    await tx.insert(items).values({ cartId, productId, quantity, seenName: product.name, seenPrice: product.price.amount });
  });
}

export const removeItem = (db: Db, productId: string, change: Change) =>
  inCart(db, change, async (tx, cartId) => {
    await tx.delete(items).where(and(eq(items.cartId, cartId), eq(items.productId, productId)));
  });

export const emptyCart = (db: Db, change: Change) =>
  inCart(db, change, async (tx, cartId) => {
    await tx.delete(items).where(eq(items.cartId, cartId));
  });

/** One change at a time per cart: the row stays locked until `work` is done. */
async function inCart(db: Db, { owner, version }: Change, work: (tx: Tx, cartId: string) => Promise<void>) {
  await db.transaction(async (tx) => {
    // A cart that rested too long is gone, even if nobody has cleaned up yet.
    await tx.delete(carts).where(and(eq(carts.owner, owner), lte(carts.updatedAt, tooOld)));
    const [cart] = await tx
      .insert(carts)
      .values({ owner, version: 1 })
      .onConflictDoUpdate({ target: carts.owner, set: { version: sql`${carts.version} + 1`, updatedAt: sql`now()` } })
      .returning({ id: carts.id, version: carts.version });
    if (version !== undefined && cart!.version !== version + 1) {
      throw new Problem(412, "CHANGED_MEANWHILE", "This cart was changed somewhere else.");
    }
    await work(tx, cart!.id);
  });
}

/** Delete carts that nobody touched for KEEP_DAYS. Returns how many. */
export async function deleteOldCarts(db: Db): Promise<number> {
  return (await db.delete(carts).where(lte(carts.updatedAt, tooOld)).returning({ id: carts.id })).length;
}

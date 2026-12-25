import { Problem } from "@nexacommerce/service-kit";
import { and, asc, desc, eq, getTableColumns, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { explain } from "./conflicts.js";
import { decodeCursor, encodeCursor } from "./cursor.js";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db } from "./db/client.js";
import { categories, products, type Category, type Product } from "./db/schema.js";
import type { AdminSearch, NewProduct, ProductChanges, ProductSearch } from "./schemas.js";

export type Row = Product & { category: Category };

const { search, ...columns } = getTableColumns(products);
const notFound = () => new Problem(404, "PRODUCT_NOT_FOUND", "There is no such product.");
const noCategory = () =>
  new Problem(422, "VALIDATION_ERROR", "One or more fields are invalid.", [
    { field: "categoryId", code: "UNKNOWN", message: "There is no such category." },
  ]);
const published = eq(products.status, "published");
const matches = (q?: string) => (q ? sql`${products.search} @@ ${toQuery(q)}` : undefined);

/** All words must occur. The last one may be unfinished, as people type it. */
function toQuery(q: string): SQL {
  const words = q.normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length === 0) return sql`''::tsquery`;
  // Only letters and digits are left, so nothing here can be search syntax.
  const all = words.map((w, i) => (i === words.length - 1 ? `${w}:*` : w)).join(" & ");
  // "simple" as well, because article numbers and names aren't always English.
  return sql`(to_tsquery('english', ${all}) || to_tsquery('simple', ${all}))`;
}

const select = (db: Db) =>
  db
    .select({ ...columns, category: getTableColumns(categories) })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId));

type Order = { column: PgColumn; type: SQL; down: boolean; text: SQL<string> };
// As text, exactly as stored: JavaScript would round the times to milliseconds.
const byTime = (column: PgColumn): Order => ({
  column,
  type: sql`timestamptz`,
  down: true,
  text: sql`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
});
const byPrice = (down: boolean): Order => ({
  column: products.priceAmount,
  type: sql`numeric`,
  down,
  text: sql`${products.priceAmount}::text`,
});
const ORDERS: Record<string, Order> = {
  "-publishedAt": byTime(products.publishedAt),
  "-updatedAt": byTime(products.updatedAt),
  price: byPrice(false),
  "-price": byPrice(true),
};

async function page(db: Db, filter: (SQL | undefined)[], sort: string, limit: number, cursor?: string) {
  const { column, type, down, text } = ORDERS[sort]!;
  const from = cursor && decodeCursor(cursor, sort);
  const direction = down ? desc : asc;
  const rows = await db
    .select({
      ...columns,
      category: getTableColumns(categories),
      position: text.as("position"),
    })
    .from(products)
    .innerJoin(categories, eq(categories.id, products.categoryId))
    .where(
      and(
        ...filter,
        from
          ? sql`(${column}, ${products.id}) ${down ? sql`<` : sql`>`} (${from.value}::${type}, ${from.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(direction(column), direction(products.id))
    .limit(limit + 1); // one more than asked for tells whether there is a next page
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const hasMore = rows.length > limit;
  return {
    items: items as Row[],
    page: { hasMore, nextCursor: hasMore ? encodeCursor({ sort, value: last!.position, id: last!.id }) : null },
  };
}

export function searchPublished(db: Db, s: ProductSearch) {
  return page(
    db,
    [
      published,
      matches(s.q),
      s.ids ? inArray(products.id, s.ids.split(",")) : undefined,
      s.category ? eq(categories.slug, s.category) : undefined,
      s.minPrice ? gte(products.priceAmount, s.minPrice) : undefined,
      s.maxPrice ? lte(products.priceAmount, s.maxPrice) : undefined,
    ],
    s.sort ?? "-publishedAt",
    s.limit ?? 24,
    s.cursor,
  );
}

export function searchAll(db: Db, s: AdminSearch) {
  return page(
    db,
    [matches(s.q), s.status ? eq(products.status, s.status) : undefined],
    "-updatedAt",
    s.limit ?? 24,
    s.cursor,
  );
}

/** By ID or slug. A draft is "not found", so nobody can find out what is planned. */
export async function getPublished(db: Db, key: string): Promise<Row> {
  const byId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key);
  const [found] = await select(db).where(and(published, byId ? eq(products.id, key) : eq(products.slug, key)));
  if (!found) throw notFound();
  return found;
}

export async function getAny(db: Db, id: string): Promise<Row> {
  const [found] = await select(db).where(eq(products.id, id));
  if (!found) throw notFound();
  return found;
}

function toColumns({ price, image, ...rest }: ProductChanges) {
  return {
    ...rest,
    ...(rest.name && { name: rest.name.trim() }),
    ...(rest.sku && { sku: rest.sku.trim() }),
    ...(price && { priceAmount: price.amount, priceCurrency: price.currency }),
    ...(image !== undefined && { imageUrl: image?.url ?? null, imageAlt: image?.alt.trim() ?? null }),
  };
}

export async function addProduct(db: Db, fields: NewProduct): Promise<Row> {
  refuseZero(fields);
  const values = toColumns(fields) as typeof products.$inferInsert;
  const [added] = await explain(db.insert(products).values(values).returning({ id: products.id }), noCategory);
  return getAny(db, added!.id);
}

/** `version` is what the editor saw. Somebody else's change since then wins. */
export async function changeProduct(db: Db, id: string, changes: ProductChanges, version?: number): Promise<Row> {
  refuseZero(changes);
  return update(db, id, toColumns(changes), version);
}

export async function setPublished(db: Db, id: string, publish: boolean, version?: number): Promise<Row> {
  const current = await getAny(db, id);
  if ((current.status === "published") === publish) return current; // a repeated request
  return update(
    db,
    id,
    publish
      ? { status: "published" as const, publishedAt: sql`coalesce(${products.publishedAt}, now())` }
      : { status: "draft" as const },
    version,
  );
}

async function update(db: Db, id: string, values: object, version?: number): Promise<Row> {
  const [changed] = await explain(
    db
      .update(products)
      .set({ ...values, version: sql`${products.version} + 1`, updatedAt: sql`now()` })
      .where(and(eq(products.id, id), version === undefined ? undefined : eq(products.version, version)))
      .returning({ id: products.id }),
    noCategory,
  );
  if (!changed) {
    await getAny(db, id); // or it doesn't exist at all
    throw new Problem(412, "CHANGED_MEANWHILE", "Somebody else changed this product since you opened it.");
  }
  return getAny(db, id);
}

function refuseZero({ price }: ProductChanges) {
  if (price && Number(price.amount) === 0) {
    throw new Problem(422, "VALIDATION_ERROR", "One or more fields are invalid.", [
      { field: "price.amount", code: "TOO_SMALL", message: "The price must be more than zero." },
    ]);
  }
}

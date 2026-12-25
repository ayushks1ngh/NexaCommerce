import { sql, type SQL } from "drizzle-orm";
import { char, check, customType, index, integer, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Part of web addresses. */
    slug: text("slug").notNull().unique(),
    /** Order in lists, lowest first. */
    position: integer("position").notNull().default(0),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("categories_name_unique").on(sql`lower(${t.name})`)],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The shop's own article number. */
    sku: text("sku").notNull().unique(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    // Exact decimals, and text in JavaScript. Never a floating-point number.
    priceAmount: numeric("price_amount", { precision: 12, scale: 2 }).notNull(),
    priceCurrency: char("price_currency", { length: 3 }).notNull(),
    categoryId: uuid("category_id").notNull().references(() => categories.id, { onDelete: "restrict" }),
    imageUrl: text("image_url"),
    imageAlt: text("image_alt"),
    status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
    /** When customers could first see it. Stays when it is withdrawn and shown again. */
    publishedAt: time("published_at"),
    /** Goes up with every change, so that two editors can't overwrite each other. */
    version: integer("version").notNull().default(1),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
    /** What the search looks in. Kept up to date by PostgreSQL. Words in the name count most. */
    search: tsvector("search").generatedAlwaysAs(
      (): SQL => sql`setweight(to_tsvector('english', ${products.name}), 'A') || setweight(to_tsvector('simple', ${products.sku}), 'A') || setweight(to_tsvector('english', ${products.description}), 'B')`,
    ),
  },
  (t) => [
    check("products_status_known", sql`${t.status} in ('draft', 'published')`),
    check("products_published_dated", sql`${t.status} = 'draft' or ${t.publishedAt} is not null`),
    check("products_price_positive", sql`${t.priceAmount} > 0`),
    // One currency until the shop decides how to sell in several.
    check("products_currency", sql`${t.priceCurrency} = 'USD'`),
    check("products_image_described", sql`(${t.imageUrl} is null) = (${t.imageAlt} is null)`),
    // Customers only ever see published products, so only those are indexed for them.
    index("products_newest_idx").on(t.publishedAt, t.id).where(sql`${t.status} = 'published'`),
    index("products_price_idx").on(t.priceAmount, t.id).where(sql`${t.status} = 'published'`),
    index("products_category_idx").on(t.categoryId, t.publishedAt, t.id),
    index("products_updated_idx").on(t.updatedAt, t.id),
    index("products_search_idx").using("gin", t.search),
  ],
);

export type Category = typeof categories.$inferSelect;
export type Product = Omit<typeof products.$inferSelect, "search">;

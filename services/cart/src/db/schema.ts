import { sql } from "drizzle-orm";
import { check, index, integer, numeric, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const moment = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

/** One per person. */
export const carts = pgTable(
  "carts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The `sub` of the person's token. See ADR-008 for why not the User Service's ID. */
    owner: text("owner").notNull().unique(),
    /** Goes up with every change, so that two open pages can't overwrite each other. */
    version: integer("version").notNull().default(0),
    createdAt: moment("created_at"),
    /** Carts that rest too long are deleted. */
    updatedAt: moment("updated_at"),
  },
  (t) => [index("carts_updated_idx").on(t.updatedAt)],
);

/**
 * What somebody wants to buy. Name and price are what they saw, to show when the
 * Product Service can't be asked. They are never what an order may charge.
 */
export const items = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
    // Lives in another service's database, so there is no foreign key.
    productId: uuid("product_id").notNull(),
    quantity: integer("quantity").notNull(),
    seenName: text("seen_name").notNull(),
    seenPrice: numeric("seen_price", { precision: 12, scale: 2 }).notNull(),
    addedAt: moment("added_at"),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.productId] }),
    check("cart_items_quantity", sql`${t.quantity} between 1 and 20`),
  ],
);

export type Item = typeof items.$inferSelect;

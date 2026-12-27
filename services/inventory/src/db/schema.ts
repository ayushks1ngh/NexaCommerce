import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const moment = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();
const oneOf = (column: string, values: readonly string[]) => sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(", ")})`);

/** How many there are. A product without a row has none. */
export const stock = pgTable(
  "stock",
  {
    productId: uuid("product_id").primaryKey(),
    /** In the warehouse and not sold. */
    onHand: integer("on_hand").notNull().default(0),
    /** Of those, promised to orders that are being paid. */
    reserved: integer("reserved").notNull().default(0),
    updatedAt: moment("updated_at"),
  },
  // Whatever the code does, more than there is can't be promised.
  () => [check("stock_not_oversold", sql`reserved >= 0 and reserved <= on_hand`)],
);

export const RESERVATION_STATUSES = ["held", "committed", "released"] as const;

export const reservations = pgTable(
  "reservations",
  {
    /** Chosen by the Order Service: the order's ID. */
    id: uuid("id").primaryKey(),
    status: text("status").$type<(typeof RESERVATION_STATUSES)[number]>().notNull().default("held"),
    heldAt: moment("held_at"),
    updatedAt: moment("updated_at"),
  },
  () => [
    check("reservations_status_known", oneOf("status", RESERVATION_STATUSES)),
    index("reservations_held_idx").on(sql`held_at`).where(sql`status = 'held'`),
  ],
);

export const reservationItems = pgTable(
  "reservation_items",
  {
    reservationId: uuid("reservation_id").notNull().references(() => reservations.id),
    productId: uuid("product_id").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [primaryKey({ columns: [t.reservationId, t.productId] }), check("reservation_items_quantity", sql`quantity > 0`)],
);

/** Why staff change stock. "sold" is only ever written by an order. */
export const REASONS = ["received", "returned", "counted", "damaged", "lost"] as const;

/** Every change of `on_hand`. Rows are only added, and add up to it. */
export const movements = pgTable(
  "movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id").notNull(),
    change: integer("change").notNull(),
    /** `on_hand` afterwards. */
    onHand: integer("on_hand").notNull(),
    reason: text("reason").$type<(typeof REASONS)[number] | "sold">().notNull(),
    note: text("note"),
    /** The `sub` of the person, or null for an order. */
    actor: text("actor"),
    reservationId: uuid("reservation_id"),
    /** One request, however often it is sent. */
    requestKey: uuid("request_key"),
    at: moment("at"),
  },
  (t) => [
    index("movements_product_idx").on(t.productId, t.at),
    uniqueIndex("movements_request_unique").on(t.requestKey),
    check("movements_change", sql`change <> 0 and on_hand >= 0`),
    check("movements_reason_known", oneOf("reason", [...REASONS, "sold"])),
    check("movements_has_origin", sql`(reason = 'sold') = (reservation_id is not null) and (reason = 'sold') = (actor is null)`),
  ],
);

export type Movement = typeof movements.$inferSelect;

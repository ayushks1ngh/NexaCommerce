import type { Event } from "@nexacommerce/service-kit/messaging";
import { sql } from "drizzle-orm";
import { bigint, check, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const moment = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();
const money = (name: string) => numeric(name, { precision: 14, scale: 2 }).notNull();

export const STATUSES = ["pending_payment", "payment_failed", "confirmed", "shipped", "delivered"] as const;
export type Status = (typeof STATUSES)[number];

export type Address = {
  recipientName: string;
  line1: string;
  line2: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  countryCode: string;
};

/** What was agreed when it was placed. Only status, version and time ever change. */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** For people: short, and without letters that look alike. */
    reference: text("reference").notNull().unique(),
    /** The User Service's ID. Lasts, whoever signs people in (ADR-006). */
    customerId: uuid("customer_id").notNull(),
    /** The `sub` of the token, so that reading orders needs no other service. */
    owner: text("owner").notNull(),
    status: text("status").$type<Status>().notNull().default("pending_payment"),
    currency: text("currency").notNull(),
    subtotal: money("subtotal"),
    shipping: money("shipping"),
    total: money("total"),
    address: jsonb("address").$type<Address>().notNull(),
    paymentMethod: text("payment_method").notNull(),
    /** One request, however often it is sent. */
    requestKey: uuid("request_key").notNull(),
    requestHash: text("request_hash").notNull(),
    /** Which cart, in which state, was ordered. */
    cartId: uuid("cart_id").notNull(),
    cartVersion: integer("cart_version").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: moment("created_at"),
    updatedAt: moment("updated_at"),
  },
  (t) => [
    uniqueIndex("orders_request_unique").on(t.owner, t.requestKey),
    // The same cart can't be ordered twice, not even from two pages at once. After
    // a declined payment it can.
    uniqueIndex("orders_cart_unique").on(t.cartId, t.cartVersion).where(sql`${t.status} <> 'payment_failed'`),
    index("orders_owner_idx").on(t.owner, t.createdAt, t.id),
    index("orders_newest_idx").on(t.createdAt, t.id),
    index("orders_pending_idx").on(t.createdAt).where(sql`${t.status} = 'pending_payment'`),
    check("orders_status_known", sql`${t.status} in (${sql.raw(STATUSES.map((s) => `'${s}'`).join(", "))})`),
    check("orders_total_adds_up", sql`${t.total} = ${t.subtotal} + ${t.shipping} and ${t.subtotal} > 0 and ${t.shipping} >= 0`),
  ],
);

export const items = pgTable(
  "order_items",
  {
    orderId: uuid("order_id").notNull().references(() => orders.id),
    position: integer("position").notNull(),
    productId: uuid("product_id").notNull(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: money("unit_price"),
    lineTotal: money("line_total"),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.position] }),
    check("order_items_total", sql`${t.quantity} > 0 and ${t.lineTotal} = ${t.unitPrice} * ${t.quantity}`),
  ],
);

/** How an order got where it is. Rows are only ever added. */
export const events = pgTable(
  "order_events",
  {
    orderId: uuid("order_id").notNull().references(() => orders.id),
    version: integer("version").notNull(),
    status: text("status").$type<Status>().notNull(),
    /** The `sub` of the person who did it, or null for the system. */
    actor: text("actor"),
    at: moment("at"),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.version] })],
);

/**
 * Events on their way to the other services (ADR-011). Written together with the
 * change they are about, so that neither exists without the other.
 */
export const outbox = pgTable(
  "outbox",
  {
    /** The event's own ID. */
    id: uuid("id").primaryKey(),
    // Not `serial`: its sequence would need a permission of its own.
    position: bigint("position", { mode: "number" }).generatedAlwaysAsIdentity(),
    event: jsonb("event").$type<Event>().notNull(),
    createdAt: moment("created_at"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [
    index("outbox_waiting_idx").on(t.position).where(sql`${t.sentAt} is null`),
    index("outbox_sent_idx").on(t.sentAt).where(sql`${t.sentAt} is not null`),
  ],
);

/** The memory of the fake payment provider. Goes away with it in Phase 8. */
export const fakePayments = pgTable("fake_payments", {
  orderId: uuid("order_id").primaryKey(),
  amount: money("amount"),
  outcome: text("outcome").$type<"approved" | "declined">().notNull(),
});

export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof items.$inferSelect;
export type OrderEvent = typeof events.$inferSelect;

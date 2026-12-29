import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const moment = (name: string) => timestamp(name, { withTimezone: true });

export const KINDS = ["order_confirmed", "order_payment_failed", "order_shipped", "order_delivered"] as const;
export type Kind = (typeof KINDS)[number];

/** What customers are told. The words are chosen where it is shown. */
export const notifications = pgTable(
  "notifications",
  {
    /** The event's ID. An event that arrives again finds its place taken. */
    id: uuid("id").primaryKey(),
    /** The User Service's ID. */
    customerId: uuid("customer_id").notNull(),
    kind: text("kind").$type<Kind>().notNull(),
    orderId: uuid("order_id").notNull(),
    orderReference: text("order_reference").notNull(),
    /** When it happened, not when we heard of it. */
    at: moment("at").notNull(),
    readAt: moment("read_at"),
    createdAt: moment("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("notifications_customer_idx").on(t.customerId, t.at, t.id),
    index("notifications_unread_idx").on(t.customerId).where(sql`${t.readAt} is null`),
    check("notifications_kind_known", sql`${t.kind} in (${sql.raw(KINDS.map((k) => `'${k}'`).join(", "))})`),
  ],
);

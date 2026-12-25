import { sql } from "drizzle-orm";
import { boolean, char, check, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

// The rules that must always hold are constraints here, not only checks in code:
// code has bugs and runs in several copies at once.

const time = (name: string) => timestamp(name, { withTimezone: true, mode: "date" }).notNull().defaultNow();

export const users = pgTable(
  "users",
  {
    /** What other services know this person by. The Auth0 subject stays in here. */
    id: uuid("id").primaryKey().defaultRandom(),
    authSubject: text("auth_subject").notNull().unique(),
    displayName: text("display_name"),
    /** A copy for support to search by. Auth0 is the authority. */
    email: text("email"),
    status: text("status", { enum: ["active", "suspended"] }).notNull().default("active"),
    createdAt: time("created_at"),
    updatedAt: time("updated_at"),
  },
  (t) => [
    check("users_status_known", sql`${t.status} in ('active', 'suspended')`),
    index("users_email_idx").on(sql`lower(${t.email}) text_pattern_ops`),
    index("users_created_idx").on(t.createdAt, t.id),
  ],
);

export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    recipientName: text("recipient_name").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city").notNull(),
    region: text("region"),
    postalCode: text("postal_code"),
    countryCode: char("country_code", { length: 2 }).notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: time("created_at"),
    updatedAt: time("updated_at"),
  },
  (t) => [
    index("addresses_user_idx").on(t.userId, t.createdAt),
    uniqueIndex("addresses_one_default").on(t.userId).where(sql`${t.isDefault}`),
  ],
);

/** Who suspended or restored whom, and why. Rows are only ever added. */
export const statusChanges = pgTable(
  "status_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["active", "suspended"] }).notNull(),
    reason: text("reason").notNull(),
    changedBy: text("changed_by").notNull(),
    changedAt: time("changed_at"),
  },
  (t) => [index("status_changes_user_idx").on(t.userId, t.changedAt)],
);

export type User = typeof users.$inferSelect;
export type Address = typeof addresses.$inferSelect;

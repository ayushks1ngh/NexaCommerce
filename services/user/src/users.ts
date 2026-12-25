import { and, desc, eq, sql } from "drizzle-orm";
import type { Caller } from "./auth.js";
import type { Db } from "./db/client.js";
import { statusChanges, users, type User } from "./db/schema.js";
import { Problem } from "./problem.js";

/**
 * The profile that belongs to the caller, created on their first visit. Safe to
 * call twice at once: the unique subject lets only one insert win, and both read
 * the same row afterwards.
 */
export async function currentUser(db: Db, caller: Caller): Promise<User> {
  const mine = eq(users.authSubject, caller.subject);
  let [user] = await db.select().from(users).where(mine);
  if (!user) {
    await db
      .insert(users)
      .values({ authSubject: caller.subject, email: caller.email })
      .onConflictDoNothing({ target: users.authSubject });
    [user] = await db.select().from(users).where(mine);
  }
  if (user!.status === "suspended") {
    throw new Problem(403, "ACCOUNT_SUSPENDED", "This account is suspended.");
  }
  if (caller.email && caller.email !== user!.email) {
    [user] = await db.update(users).set({ email: caller.email, updatedAt: new Date() }).where(mine).returning();
  }
  return user!;
}

export async function changeProfile(db: Db, id: string, changes: { displayName: string | null }): Promise<User> {
  const [user] = await db
    .update(users)
    .set({ displayName: changes.displayName?.trim() ?? null, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning();
  return user!;
}

export async function searchUsers(db: Db, search: { q?: string; limit: number; cursor?: string }) {
  // One more than asked for tells whether there is a next page. The position is
  // looked up from the last ID, so equal creation times can't skip anybody.
  const rows = await db
    .select()
    .from(users)
    .where(
      and(
        search.q ? sql`lower(${users.email}) like ${likePrefix(search.q)}` : undefined,
        search.cursor
          ? sql`(${users.createdAt}, ${users.id}) < (select c.created_at, c.id from users c where c.id = ${search.cursor})`
          : undefined,
      ),
    )
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(search.limit + 1);
  const items = rows.slice(0, search.limit);
  const hasMore = rows.length > search.limit;
  return { items, page: { hasMore, nextCursor: hasMore ? items.at(-1)!.id : null } };
}

const likePrefix = (text: string) => `${text.trim().toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;

export async function changeStatus(
  db: Db,
  admin: User,
  id: string,
  change: { status: User["status"]; reason: string },
): Promise<User> {
  if (id === admin.id) throw new Problem(409, "OWN_ACCOUNT", "You can't change the status of your own account.");
  return db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, id)).for("update");
    if (!user) throw new Problem(404, "USER_NOT_FOUND", "There is no such user.");
    if (user.status === change.status) return user; // a repeated request, already recorded
    await tx.insert(statusChanges).values({
      userId: id,
      status: change.status,
      reason: change.reason.trim(),
      changedBy: admin.authSubject,
    });
    const [changed] = await tx
      .update(users)
      .set({ status: change.status, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return changed!;
  });
}

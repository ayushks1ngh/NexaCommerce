import { Problem } from "@nexacommerce/service-kit";
import { asc, eq } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { categories, type Category } from "./db/schema.js";
import { explain } from "./conflicts.js";
import type { CategoryChanges, NewCategory } from "./schemas.js";

const inUse = () => new Problem(409, "CATEGORY_IN_USE", "This category still has products.");
const notFound = () => new Problem(404, "CATEGORY_NOT_FOUND", "There is no such category.");

export const listCategories = (db: Db): Promise<Category[]> =>
  db.select().from(categories).orderBy(asc(categories.position), asc(categories.name));

export async function addCategory(db: Db, fields: NewCategory): Promise<Category> {
  const [added] = await explain(db.insert(categories).values({ ...fields, name: fields.name.trim() }).returning());
  return added!;
}

export async function changeCategory(db: Db, id: string, changes: CategoryChanges): Promise<Category> {
  const [changed] = await explain(
    db
      .update(categories)
      .set({ ...changes, ...(changes.name && { name: changes.name.trim() }), updatedAt: new Date() })
      .where(eq(categories.id, id))
      .returning(),
  );
  if (!changed) throw notFound();
  return changed;
}

export async function removeCategory(db: Db, id: string): Promise<void> {
  const removed = await explain(db.delete(categories).where(eq(categories.id, id)).returning({ id: categories.id }), inUse);
  if (removed.length === 0) throw notFound();
}

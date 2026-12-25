import { Problem } from "@nexacommerce/service-kit";

// The database decides what is unique; asking first would lose races. This turns
// its refusals into answers that name the field.

const taken = (field: string, what: string) =>
  new Problem(409, "ALREADY_USED", `This ${what} is already used.`, [
    { field, code: "ALREADY_USED", message: `This ${what} is already used.` },
  ]);

const ANSWERS: Record<string, () => Problem> = {
  products_sku_unique: () => taken("sku", "article number"),
  products_slug_unique: () => taken("slug", "web address"),
  categories_slug_unique: () => taken("slug", "web address"),
  categories_name_unique: () => taken("name", "name"),
};

/** `onMissing` answers when the link between a product and its category would break. */
export async function explain<T>(query: PromiseLike<T>, onMissing?: () => Problem): Promise<T> {
  try {
    return await query;
  } catch (error) {
    const { constraint_name, code } = ((error as Error).cause ?? error) as Record<string, string | undefined>;
    const answer = code === "23503" ? onMissing : ANSWERS[constraint_name ?? ""];
    throw answer ? answer() : error;
  }
}

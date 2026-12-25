/** As in the Cart Service's contract. */
export const MAX_QUANTITY = 20;

/** What was typed as a quantity, or null if it isn't one. */
export function readQuantity(form: FormData): number | null {
  const typed = String(form.get("quantity") ?? "").trim();
  const quantity = /^\d{1,2}$/.test(typed) ? Number(typed) : 0;
  return quantity >= 1 && quantity <= MAX_QUANTITY ? quantity : null;
}

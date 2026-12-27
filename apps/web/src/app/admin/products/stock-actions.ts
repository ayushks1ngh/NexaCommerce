"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { unlessDown } from "@/lib/services/client";
import { adjustStock } from "@/lib/stock/client";
import { MAX_CHANGE, readChange } from "@/lib/stock/reasons";

export type StockState = {
  values?: { change: string; reason: string; note: string };
  message?: string;
  saved?: boolean;
  /** Set when an attempt may have been saved: the next one has to use the same key. */
  key?: string;
};

const MESSAGES: Record<string, string> = {
  MISSING_PERMISSION: "Your account doesn't have the permission for this.",
  NOT_ENOUGH_STOCK: "That is more than is available. Units promised to orders can't be taken away.",
  TOO_MUCH_STOCK: "That is more than a product can have.",
  KEY_REUSED: "An earlier attempt was saved with different values. Please check the numbers above.",
};

export async function changeStock(
  productId: string,
  offeredKey: string,
  previous: StockState,
  form: FormData
): Promise<StockState> {
  await requireRole("admin", "/admin/products");
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const values = { change: text("change"), reason: text("reason"), note: text("note") };
  const change = readChange(form);
  if (change === null) {
    const limit = MAX_CHANGE.toLocaleString("en-US");
    return { ...previous, saved: false, values, message: `Enter a whole number other than 0, up to ${limit}.` };
  }
  const key = previous.key ?? offeredKey;
  const { reason, note } = values;
  const result = await unlessDown(() => adjustStock(productId, { change, reason, ...(note && { note }) }, key));
  if (!result) {
    return { values, key, message: "We couldn't confirm this. You can safely try again: it won't count twice." };
  }
  revalidatePath(`/admin/products/${productId}`);
  if (!result.ok) return { values, message: MESSAGES[result.code] ?? "Please check what you entered." };
  return { saved: true };
}

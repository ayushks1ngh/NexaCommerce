import type { Reason } from "./client";

/** In the sequence of the list staff choose from. */
export const REASONS: Record<Reason, string> = {
  received: "Received",
  returned: "Returned by a customer",
  counted: "Corrected after counting",
  damaged: "Damaged",
  lost: "Lost",
};
export const reasonName = (reason: Reason | "sold") => (reason === "sold" ? "Sold" : REASONS[reason]);

export const MAX_CHANGE = 100_000;

/** A whole number other than zero, or null. */
export function readChange(form: FormData): number | null {
  const text = String(form.get("change") ?? "").trim();
  const change = /^[+-]?\d{1,6}$/.test(text) ? Number(text) : 0;
  return change !== 0 && Math.abs(change) <= MAX_CHANGE ? change : null;
}

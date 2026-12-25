import type { Money } from "./products/types";

// Formats a Money value for display. The stored amount is a decimal string
// (never a float); we parse it only at the presentation boundary to format it
// with Intl.NumberFormat. This keeps the stored representation float-free per
// docs/API.md §2.1 while still showing a localized currency string.
export function formatMoney(money: Money, locale = "en-US"): string {
  const value = Number(money.amount);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: money.currency,
  }).format(value);
}

// One time zone for everyone: the server doesn't know the reader's.
const time = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
export const formatTime = (iso: string) => `${time.format(new Date(iso))} UTC`;

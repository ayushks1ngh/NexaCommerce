// Product domain types (Phase 1E).
//
// These mirror the conceptual Product/Category entities in docs/DATABASE.md and
// the money representation in docs/API.md §2.1 — WITHOUT implementing any
// backend, API, or database. They describe the shape of fixture data used to
// build the catalog/detail UI before the Product Service exists.
//
// Money: represented as { amount: string, currency: string }. The amount is a
// decimal STRING (never a floating-point number) per docs/API.md §2.1, which
// forbids floating-point money. Currency is an ISO 4217 code.

export type Money = {
  /** Decimal amount as a string, e.g. "19.99". Never a float. */
  amount: string;
  /** ISO 4217 currency code, e.g. "USD". */
  currency: string;
};

export type Category = {
  id: string;
  name: string;
  slug: string;
};

/** Availability indication for display only — not authoritative stock. */
export type Availability = "in_stock" | "out_of_stock";

export type Product = {
  id: string;
  /** Unique business key. */
  sku: string;
  name: string;
  /** URL-safe identifier used in catalog links. */
  slug: string;
  description: string;
  price: Money;
  categoryId: string;
  availability: Availability;
};

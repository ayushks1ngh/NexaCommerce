// What a visitor asked for, from the address of the products page.

export const SORTS = [
  { value: "-publishedAt", label: "Newest" },
  { value: "price", label: "Price, low to high" },
  { value: "-price", label: "Price, high to low" },
];

export type SearchParams = Record<string, string | string[] | undefined>;
export type Search = {
  q: string;
  category: string;
  minPrice: string;
  maxPrice: string;
  sort: string;
  cursor: string;
};

export function readSearch(params: SearchParams): Search {
  const text = (name: string) => {
    const value = params[name];
    return (Array.isArray(value) ? (value[0] ?? "") : (value ?? "")).trim();
  };
  return {
    q: text("q").slice(0, 100),
    category: text("category"),
    minPrice: text("minPrice"),
    maxPrice: text("maxPrice"),
    sort: SORTS.some((s) => s.value === text("sort")) ? text("sort") : SORTS[0].value,
    cursor: text("cursor"),
  };
}

/** For the service. Prices as people type them, 5 or 5.5, become 5.00 and 5.50. */
export function toQuery({ minPrice, maxPrice, ...search }: Search): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(search)) if (value) query.set(name, value);
  if (toAmount(minPrice)) query.set("minPrice", toAmount(minPrice)!);
  if (toAmount(maxPrice)) query.set("maxPrice", toAmount(maxPrice)!);
  return query.toString();
}

/** "5", "5.5" or "05.50" as an exact amount, or null if it isn't one. */
export function toAmount(typed: string): string | null {
  const match = /^0*(\d{1,9})(?:\.(\d{1,2}))?$/.exec(typed.trim());
  return match && `${match[1]}.${(match[2] ?? "").padEnd(2, "0")}`;
}

/** The address of the same search, from another position. */
export function pageHref(search: Search, cursor: string): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...search, cursor })) {
    if (value && !(name === "sort" && value === SORTS[0].value)) query.set(name, value);
  }
  return query.size ? `/products?${query}` : "/products";
}

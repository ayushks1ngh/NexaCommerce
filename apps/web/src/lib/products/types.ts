// The catalog as the Product Service describes it (services/product/openapi.json).

export type Money = {
  /** Exact decimal as text, e.g. "19.99". Never a floating-point number. */
  amount: string;
  /** ISO 4217 currency code, e.g. "USD". */
  currency: string;
};

export type Category = { id: string; name: string; slug: string };

export type Product = {
  id: string;
  sku: string;
  name: string;
  /** Part of the product's web address. */
  slug: string;
  description: string;
  price: Money;
  image: { url: string; alt: string } | null;
  category: Category;
};

export type AdminProduct = Product & {
  status: "draft" | "published";
  /** Goes up with every change. Sent back when saving, so nobody overwrites others. */
  version: number;
};

export type Page<T> = {
  items: T[];
  page: { nextCursor: string | null; hasMore: boolean };
};

export type ProductInput = {
  sku: string;
  slug: string;
  name: string;
  description: string;
  price: Money;
  categoryId: string;
  image: { url: string; alt: string } | null;
};

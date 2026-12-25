import { closed, Id, line, Time } from "@nexacommerce/service-kit";
import { Type, type Static } from "typebox";

// Separate schemas for customers and staff: a draft's fields can't slip into a
// public answer, because the public schema doesn't have them.

const Slug = Type.String({
  maxLength: 100,
  // Never the form of an ID, so that one address can take either.
  pattern: "^(?![0-9a-f]{8}-[0-9a-f]{4}-)[a-z0-9]+(-[a-z0-9]+)*$",
  description: "For web addresses: lower case letters, digits and single hyphens",
});
const Amount = Type.String({ pattern: "^(0|[1-9][0-9]{0,8})\\.[0-9]{2}$", description: "Exact, for example 19.99" });
const Price = Type.Object({ amount: Amount, currency: Type.Enum(["USD"]) }, closed);
const Text = Type.String({ maxLength: 5000, pattern: "^[^\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]*$" });
const Image = Type.Object(
  {
    url: Type.String({ maxLength: 2000, pattern: "^https://[^\\s\"'<>\\\\]+$" }),
    alt: line(300, "What the picture shows, for people who can't see it"),
  },
  closed,
);

const CategoryRef = Type.Object({ id: Id, name: line(80), slug: Slug });
export const Category = CategoryRef;
export const CategoryList = Type.Object({ items: Type.Array(Category) });

const shown = {
  id: Id,
  sku: line(40),
  slug: Slug,
  name: line(150),
  description: Text,
  price: Price,
  image: Type.Union([Image, Type.Null()]),
  category: CategoryRef,
};
export const Product = Type.Object(shown);

const Page = Type.Object({ nextCursor: Type.Union([Type.String(), Type.Null()]), hasMore: Type.Boolean() });
export const ProductPage = Type.Object({ items: Type.Array(Product), page: Page });

const paging = {
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 24 })),
  cursor: Type.Optional(Type.String({ maxLength: 200, pattern: "^[\\w-]+$" })),
};
const UUID = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";
export const ProductSearch = Type.Object(
  {
    ids: Type.Optional(
      Type.String({ pattern: `^${UUID}(,${UUID}){0,99}$`, description: "Only these products, separated by commas. Unpublished ones are left out" }),
    ),
    q: Type.Optional(line(100, "Words to look for in the name, the article number and the description. All must occur.")),
    category: Type.Optional(Slug),
    minPrice: Type.Optional(Amount),
    maxPrice: Type.Optional(Amount),
    sort: Type.Optional(Type.Enum(["-publishedAt", "price", "-price"], { default: "-publishedAt" })),
    ...paging,
  },
  closed,
);
export type ProductSearch = Static<typeof ProductSearch>;
export const ProductKey = Type.Object({
  product: Type.String({ maxLength: 100, pattern: "^[a-z0-9-]+$", description: "The ID or the slug" }),
});

// --- For staff ---

export const AdminProduct = Type.Object({
  ...shown,
  status: Type.Enum(["draft", "published"]),
  publishedAt: Type.Union([Time, Type.Null()]),
  version: Type.Integer(),
  createdAt: Time,
  updatedAt: Time,
});
export const AdminProductPage = Type.Object({ items: Type.Array(AdminProduct), page: Page });
export const AdminSearch = Type.Object(
  { q: ProductSearch.properties.q, status: Type.Optional(Type.Enum(["draft", "published"])), ...paging },
  closed,
);
export type AdminSearch = Static<typeof AdminSearch>;

const editable = {
  sku: line(40),
  slug: Slug,
  name: line(150),
  description: Text,
  price: Price,
  categoryId: Id,
  image: Type.Union([Image, Type.Null()]),
};
export const NewProduct = Type.Object(
  { ...editable, description: Type.Optional(Text), image: Type.Optional(editable.image) },
  closed,
);
export type NewProduct = Static<typeof NewProduct>;
export const ProductChanges = Type.Partial(Type.Object(editable), { ...closed, minProperties: 1 });
export type ProductChanges = Static<typeof ProductChanges>;
export const Publication = Type.Object({ published: Type.Boolean() }, closed);
export const ProductId = Type.Object({ productId: Id });

const category = { name: line(80), slug: Slug, position: Type.Integer({ minimum: 0, maximum: 10_000 }) };
export const AdminCategory = Type.Object({ id: Id, ...category });
export const AdminCategoryList = Type.Object({ items: Type.Array(AdminCategory) });
export const NewCategory = Type.Object({ ...category, position: Type.Optional(category.position) }, closed);
export type NewCategory = Static<typeof NewCategory>;
export const CategoryChanges = Type.Partial(Type.Object(category), { ...closed, minProperties: 1 });
export type CategoryChanges = Static<typeof CategoryChanges>;
export const CategoryId = Type.Object({ categoryId: Id });

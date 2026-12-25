import { createService, problems, type ServiceOptions } from "@nexacommerce/service-kit";
import { sql } from "drizzle-orm";
import type { FastifyReply } from "fastify";
import { Type } from "typebox";
import { addCategory, changeCategory, listCategories, removeCategory } from "./categories.js";
import type { Db } from "./db/client.js";
import * as P from "./products.js";
import * as S from "./schemas.js";

// Shared caches may keep public answers for a minute. So a withdrawn product can
// still be shown that long; ordering it is checked again at checkout.
const PUBLIC_CACHE = "public, max-age=60";

export async function buildApp({ db, ...options }: ServiceOptions & { db: Db }) {
  const { app, caller } = await createService(options, {
    title: "NexaCommerce Product Service",
    description: "The catalog: products and categories. Owner of the product database. Stock belongs to the Inventory Service.",
    ready: () => db.execute(sql`select 1`),
    publicRoutes: ["/v1/products", "/v1/products/:product", "/v1/categories"],
  });

  // --- For everybody: published products only ---

  const open = (summary: string) => ({ tags: ["Catalog"], summary });

  app.get(
    "/v1/products",
    { schema: { ...open("Browse, search and filter products"), querystring: S.ProductSearch, response: { 200: S.ProductPage, ...problems(400) } } },
    async (req, reply) => {
      const { items, page } = await P.searchPublished(db, req.query);
      reply.header("cache-control", PUBLIC_CACHE);
      return { items: items.map(view), page };
    },
  );
  app.get(
    "/v1/products/:product",
    { schema: { ...open("One product, by ID or slug"), params: S.ProductKey, response: { 200: S.Product, ...problems(400, 404) } } },
    async (req, reply) => {
      const found = view(await P.getPublished(db, req.params.product));
      reply.header("cache-control", PUBLIC_CACHE);
      return found;
    },
  );
  app.get(
    "/v1/categories",
    { schema: { ...open("The categories, in the shop's order"), response: { 200: S.CategoryList, ...problems() } } },
    async (_req, reply) => {
      const items = await listCategories(db);
      reply.header("cache-control", PUBLIC_CACHE);
      return { items };
    },
  );

  // --- For staff. Reading drafts and writing need products:write, showing them to customers products:publish ---

  const staff = (summary: string, permission = "products:write") => ({
    tags: ["Administration"],
    summary: `${summary}. Needs \`${permission}\`.`,
    security: [{ accessToken: [] }],
  });
  const versioned = (reply: FastifyReply, row: P.Row) => {
    reply.header("etag", `"${row.version}"`);
    return adminView(row);
  };
  const versionOf = (headers: { "if-match"?: string }) =>
    headers["if-match"] === undefined ? undefined : Number(headers["if-match"].slice(1, -1));

  app.get(
    "/v1/admin/products",
    {
      schema: { ...staff("All products, the last changed first"), querystring: S.AdminSearch, response: { 200: S.AdminProductPage, ...problems(400, 401, 403) } },
    },
    async (req) => {
      caller(req, "products:write");
      const { items, page } = await P.searchAll(db, req.query);
      return { items: items.map(adminView), page };
    },
  );
  app.post(
    "/v1/admin/products",
    { schema: { ...staff("Add a product, as a draft"), body: S.NewProduct, response: { 201: S.AdminProduct, ...problems(400, 401, 403, 409, 422) } } },
    async (req, reply) => {
      caller(req, "products:write");
      const added = await P.addProduct(db, req.body);
      return reply.code(201).header("location", `/v1/admin/products/${added.id}`).send(versioned(reply, added));
    },
  );
  app.get(
    "/v1/admin/products/:productId",
    { schema: { ...staff("One product, also a draft"), params: S.ProductId, response: { 200: S.AdminProduct, ...problems(400, 401, 403, 404) } } },
    async (req, reply) => {
      caller(req, "products:write");
      return versioned(reply, await P.getAny(db, req.params.productId));
    },
  );
  app.patch(
    "/v1/admin/products/:productId",
    {
      schema: {
        ...staff("Change some fields of a product. With If-Match, only if nobody else changed it"),
        params: S.ProductId, headers: S.IfMatch, body: S.ProductChanges,
        response: { 200: S.AdminProduct, ...problems(400, 401, 403, 404, 409, 412, 422) },
      },
    },
    async (req, reply) => {
      caller(req, "products:write");
      return versioned(reply, await P.changeProduct(db, req.params.productId, req.body, versionOf(req.headers)));
    },
  );
  app.post(
    "/v1/admin/products/:productId/publication",
    {
      schema: {
        ...staff("Show a product to customers, or withdraw it", "products:publish"),
        params: S.ProductId, headers: S.IfMatch, body: S.Publication,
        response: { 200: S.AdminProduct, ...problems(400, 401, 403, 404, 412, 422) },
      },
    },
    async (req, reply) => {
      caller(req, "products:publish");
      return versioned(reply, await P.setPublished(db, req.params.productId, req.body.published, versionOf(req.headers)));
    },
  );

  app.get(
    "/v1/admin/categories",
    { schema: { ...staff("The categories with their positions"), response: { 200: S.AdminCategoryList, ...problems(401, 403) } } },
    async (req) => {
      caller(req, "products:write");
      return { items: await listCategories(db) };
    },
  );
  app.post(
    "/v1/admin/categories",
    { schema: { ...staff("Add a category"), body: S.NewCategory, response: { 201: S.AdminCategory, ...problems(400, 401, 403, 409, 422) } } },
    async (req, reply) => {
      caller(req, "products:write");
      return reply.code(201).send(await addCategory(db, req.body));
    },
  );
  app.patch(
    "/v1/admin/categories/:categoryId",
    {
      schema: {
        ...staff("Change a category"), params: S.CategoryId, body: S.CategoryChanges,
        response: { 200: S.AdminCategory, ...problems(400, 401, 403, 404, 409, 422) },
      },
    },
    async (req) => {
      caller(req, "products:write");
      return changeCategory(db, req.params.categoryId, req.body);
    },
  );
  app.delete(
    "/v1/admin/categories/:categoryId",
    { schema: { ...staff("Delete a category without products"), params: S.CategoryId, response: { 204: Type.Null(), ...problems(400, 401, 403, 404, 409) } } },
    async (req, reply) => {
      caller(req, "products:write");
      await removeCategory(db, req.params.categoryId);
      return reply.code(204).send(null);
    },
  );

  return app;
}

function view(row: P.Row) {
  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug,
    name: row.name,
    description: row.description,
    price: { amount: row.priceAmount, currency: row.priceCurrency as "USD" },
    image: row.imageUrl === null ? null : { url: row.imageUrl, alt: row.imageAlt! },
    category: row.category,
  };
}

function adminView(row: P.Row) {
  return {
    ...view(row),
    status: row.status,
    version: row.version,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

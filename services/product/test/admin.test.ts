import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { contractOf } from "@nexacommerce/service-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seed } from "../src/seed.js";
import { sample, startService, type Service } from "./harness.js";

let s: Service;
let categoryId: string;
beforeAll(async () => {
  s = await startService();
  categoryId = (await s.addCategory()).id;
});
afterAll(() => s.stop());

const URL_ = "/v1/admin/products";
const add = (fields: object = {}) => s.staff.call("POST", URL_, { ...sample(categoryId), ...fields });

describe("catalog administration", () => {
  it("is closed to visitors, customers and staff without the exact permission", async () => {
    const { paths } = (await contractOf(s.app)) as { paths: Record<string, Record<string, object>> };
    const operations = Object.entries(paths).flatMap(([path, methods]) =>
      Object.keys(methods).map((m) => ({ path, method: m.toUpperCase() as "GET", url: path.replace(/\{\w+\}/g, randomUUID()) })),
    );
    const isPublic = operations.filter((o) => !o.path.startsWith("/v1/admin/"));
    expect(isPublic.map((o) => `${o.method} ${o.path}`).sort()).toEqual(["GET /v1/categories", "GET /v1/products", "GET /v1/products/{product}"]);

    const customer = await s.person();
    const reader = await s.person({ claims: { permissions: ["products:read", "users:write"] } });
    const bodies: Record<string, object> = {
      [URL_]: sample(categoryId), [`${URL_}/{productId}`]: { name: "x" }, [`${URL_}/{productId}/publication`]: { published: true },
      "/v1/admin/categories": { name: "x", slug: "x" }, "/v1/admin/categories/{categoryId}": { name: "x" },
    };
    for (const o of operations.filter((o) => !isPublic.includes(o))) {
      const body = ["POST", "PATCH"].includes(o.method) ? bodies[o.path] : undefined;
      expect((await s.visitor.call(o.method, o.url, body)).status, `${o.method} ${o.path}`).toBe(401);
      for (const who of [customer, reader]) expect(await who.call(o.method, o.url, body)).toMatchObject({ status: 403, body: { code: "MISSING_PERMISSION" } });
    }
  });

  it("lets a writer prepare a product, but not show it to customers", async () => {
    const writer = await s.person({ claims: { permissions: ["products:write"] } });
    const p = (await writer.call("POST", URL_, sample(categoryId))).body;
    expect(p).toMatchObject({ status: "draft", publishedAt: null, version: 1 });
    expect((await writer.call("POST", `${URL_}/${p.id}/publication`, { published: true })).status).toBe(403);
    expect((await writer.call("PATCH", `${URL_}/${p.id}`, { status: "published" })).status).toBe(422); // no way around it
  });

  it("adds and changes a product", async () => {
    const added = await add({ name: "  Lamp  ", description: "Line one\nLine two" });
    expect(added.status).toBe(201);
    expect(added.headers.etag).toBe('"1"');
    expect(added.body).toMatchObject({ name: "Lamp", image: null });
    const url = added.headers.location as string;
    const image = { url: "https://img.example/lamp.jpg", alt: "A lamp" };
    const changed = await s.staff.call("PATCH", url, { price: { amount: "0.10", currency: "USD" }, image });
    expect(changed.body).toMatchObject({ name: "Lamp", description: "Line one\nLine two", price: { amount: "0.10" }, image, version: 2 });
    expect((await s.staff.call("PATCH", url, { image: null })).body.image).toBeNull();
  });

  it("doesn't let two editors overwrite each other", async () => {
    const url = (await add()).headers.location as string;
    const save = (name: string) => s.staff.call("PATCH", url, { name }, { "if-match": '"1"' });
    const results = await Promise.all([save("First"), save("Second"), save("Third")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 412, 412]);
    const winner = results.find((r) => r.status === 200)!.body;
    expect((await s.staff.call("GET", url)).body).toEqual(winner);
    const stale = await s.staff.call("POST", `${url}/publication`, { published: true }, { "if-match": '"1"' });
    expect(stale).toMatchObject({ status: 412, body: { code: "CHANGED_MEANWHILE" } }); // or they'd publish what they never saw
    expect((await s.staff.call("PATCH", url, { name: "x" }, { "if-match": "*" })).status).toBe(400);
  });

  it("keeps the first publication date, and repeating a request changes nothing", async () => {
    const { id } = (await add()).body;
    const publish = async (published: boolean) => (await s.staff.call("POST", `${URL_}/${id}/publication`, { published })).body;
    const first = await publish(true);
    expect(first).toMatchObject({ status: "published", publishedAt: expect.any(String) });
    expect(await publish(true)).toEqual(first);
    expect(await publish(false)).toMatchObject({ status: "draft", publishedAt: first.publishedAt });
    expect((await publish(true)).publishedAt).toBe(first.publishedAt);
  });

  it("names the field when something is already used, also for requests at the same time", async () => {
    const a = sample(categoryId);
    const same = await Promise.all([1, 2, 3].map(() => s.staff.call("POST", URL_, a)));
    expect(same.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const slug = await add({ slug: a.slug });
    expect(slug.body).toMatchObject({ code: "ALREADY_USED", errors: [{ field: "slug" }] });
    const other = (await add()).body;
    expect((await s.staff.call("PATCH", `${URL_}/${other.id}`, { sku: a.sku })).body.errors[0].field).toBe("sku");
    await s.addCategory("Books");
    const category = await s.staff.call("POST", "/v1/admin/categories", { name: "BOOKS", slug: "other-books" });
    expect(category).toMatchObject({ status: 409, body: { errors: [{ field: "name" }] } });
  });

  it("refuses what can't be sold or shown", async () => {
    const bad: [object, string][] = [
      [{ price: { amount: "0.00", currency: "USD" } }, "price.amount"],
      [{ price: { amount: "-1.00", currency: "USD" } }, "price.amount"],
      [{ price: { amount: "1.999", currency: "USD" } }, "price.amount"],
      [{ price: { amount: 19.99, currency: "USD" } }, "price.amount"],
      [{ price: { amount: "1.00", currency: "EUR" } }, "price.currency"],
      [{ slug: "Not A Slug" }, "slug"],
      [{ slug: randomUUID() }, "slug"],
      [{ name: " " }, "name"],
      [{ categoryId: randomUUID() }, "categoryId"],
      [{ image: { url: "javascript:alert(1)", alt: "x" } }, "image.url"],
      [{ image: { url: "https://img.example/a.jpg" } }, "image.alt"],
    ];
    for (const [fields, field] of bad) {
      const res = await add(fields);
      expect(res.status, JSON.stringify(fields)).toBe(422);
      expect(res.body.errors.map((e: { field: string }) => e.field)).toContain(field);
    }
  });

  it("deletes a category only when it is empty", async () => {
    const { id } = await s.addCategory();
    const p = await s.addProduct(id, {}, false);
    expect((await s.staff.call("DELETE", `/v1/admin/categories/${id}`)).body.code).toBe("CATEGORY_IN_USE");
    await s.staff.call("PATCH", `${URL_}/${p.id}`, { categoryId });
    expect((await s.staff.call("DELETE", `/v1/admin/categories/${id}`)).status).toBe(204);
    expect((await s.staff.call("DELETE", `/v1/admin/categories/${id}`)).status).toBe(404);
  });

  it("finds drafts too, page by page", async () => {
    const tag = `Findme${randomUUID().slice(0, 6)}`;
    for (let i = 0; i < 3; i++) await add({ name: `${tag} ${i}` });
    const list = async (query: string) => (await s.staff.call("GET", `${URL_}?q=${tag}&${query}`)).body;
    const first = await list("limit=2");
    expect(first.items.map((p: { name: string }) => p.name)).toEqual([`${tag} 2`, `${tag} 1`]);
    expect((await list(`limit=2&cursor=${first.page.nextCursor}`)).items).toHaveLength(1);
    expect((await list("status=published")).items).toEqual([]);
  });

  it("can put the sample catalog in place twice", async () => {
    await seed(s.db);
    await seed(s.db);
    expect((await s.visitor.call("GET", "/v1/products/ceramic-mug")).body.price.amount).toBe("12.00");
  });

  it("matches the published contract", async () => {
    const file = JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"));
    expect(await contractOf(s.app), "run `npm run openapi`").toEqual(file);
  });
});

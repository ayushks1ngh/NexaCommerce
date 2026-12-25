import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startService, type Service } from "./harness.js";

let s: Service;
beforeAll(async () => void (s = await startService()));
afterAll(() => s.stop());

type Item = { id: string; name: string; price: { amount: string } };
const get = (path: string) => s.visitor.call("GET", path);
const names = async (query: string) => ((await get(`/v1/products?${query}`)).body.items as Item[]).map((p) => p.name);

/** Every page of a list, one after the other. */
async function all(query: string, between?: (page: number) => Promise<unknown>) {
  const items: Item[] = [];
  let cursor = "";
  for (let n = 0; ; n++) {
    if (n > 50) throw new Error("The list doesn't end");
    const { body } = await get(`/v1/products?${query}${cursor && `&cursor=${cursor}`}`);
    items.push(...body.items);
    if (!body.page.hasMore) return items;
    cursor = body.page.nextCursor;
    await between?.(n);
  }
}

describe("the public catalog", () => {
  it("shows published products to everybody, without what only staff may know", async () => {
    const { id, slug } = await s.addCategory("Garden");
    const p = await s.addProduct(id, { name: "Watering Can", image: { url: "https://img.example/can.jpg", alt: "A green can" } });
    const res = await get(`/v1/products/${p.slug}`);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("public, max-age=60");
    expect(Object.keys(res.body).sort()).toEqual(["category", "description", "id", "image", "name", "price", "sku", "slug"]);
    expect(res.body).toMatchObject({ price: { amount: "19.99", currency: "USD" }, category: { name: "Garden", slug } });
    expect((await get(`/v1/products/${p.id}`)).body).toEqual(res.body);
  });

  it("never shows a draft, by any way in", async () => {
    const { id, slug } = await s.addCategory();
    const p = await s.addProduct(id, { name: "Secret Launch" }, false);
    const invisible = async () => {
      for (const key of [p.id, p.slug]) {
        const res = await get(`/v1/products/${key}`);
        expect(res).toMatchObject({ status: 404, body: { code: "PRODUCT_NOT_FOUND" } });
        expect(res.headers["cache-control"]).toBe("no-store"); // or it stays hidden after publishing
      }
      for (const query of ["q=secret", `category=${slug}`, `category=${slug}&sort=price`]) expect(await names(query)).toEqual([]);
    };
    await invisible();
    await s.staff.call("POST", `/v1/admin/products/${p.id}/publication`, { published: true });
    expect(await names("q=secret")).toEqual(["Secret Launch"]);
    await s.staff.call("POST", `/v1/admin/products/${p.id}/publication`, { published: false });
    await invisible();
  });

  it("finds words anywhere, all of them, and unfinished ones", async () => {
    const { id } = await s.addCategory();
    await s.addProduct(id, { name: "Trail Running Shoes", description: "Grip on wet rock.", sku: "SHOE-77X" });
    await s.addProduct(id, { name: "Rain Jacket", description: "For running in the rain." });
    expect(await names("q=running")).toEqual(expect.arrayContaining(["Trail Running Shoes", "Rain Jacket"]));
    expect(await names("q=RUNNING%20shoe")).toEqual(["Trail Running Shoes"]);
    expect(await names("q=jack")).toEqual(["Rain Jacket"]);
    expect(await names("q=shoe-77x")).toEqual(["Trail Running Shoes"]);
    expect(await names("q=shoes%20jacket")).toEqual([]);
  });

  it("returns the products asked for by ID, without drafts", async () => {
    const { id } = await s.addCategory();
    const [a, b, draft] = [await s.addProduct(id), await s.addProduct(id), await s.addProduct(id, {}, false)];
    const { body } = await get(`/v1/products?ids=${[a.id, b.id, draft.id, randomUUID()].join(",")}`);
    expect(body.items.map((p: Item) => p.id).sort()).toEqual([a.id, b.id].sort());
    const many = (n: number) => Array.from({ length: n }, () => randomUUID()).join(",");
    expect((await get(`/v1/products?limit=100&ids=${many(100)}`)).status).toBe(200);
    for (const ids of ["", "x", `${a.id},`, many(101)]) expect((await get(`/v1/products?ids=${ids}`)).status, ids).toBe(400);
  });

  it("treats search syntax as text", async () => {
    for (const q of ["'", "a & | !", "(((", ":*", "\\", "x'); drop table products; --", "%", "the"]) {
      expect((await get(`/v1/products?q=${encodeURIComponent(q)}`)).status, q).toBe(200);
    }
    expect(await names("q=!!!")).toEqual([]);
  });

  it("filters by category and price, and sorts by exact prices", async () => {
    const { id, slug } = await s.addCategory();
    for (const amount of ["9.99", "10.00", "100.00", "2.50"]) await s.addProduct(id, { name: amount, price: { amount, currency: "USD" } });
    const q = `category=${slug}`;
    expect(await names(`${q}&sort=price`)).toEqual(["2.50", "9.99", "10.00", "100.00"]); // as numbers, not as text
    expect(await names(`${q}&sort=-price`)).toEqual(["100.00", "10.00", "9.99", "2.50"]);
    expect(await names(`${q}&sort=price&minPrice=9.99&maxPrice=10.00`)).toEqual(["9.99", "10.00"]);
    expect(await names(q)).toEqual(["2.50", "100.00", "10.00", "9.99"]); // newest first
  });

  it("pages without gaps or repeats, with equal values and while products are added", async () => {
    const { id, slug } = await s.addCategory();
    const added = new Set<string>();
    for (let i = 0; i < 11; i++) added.add((await s.addProduct(id, { price: { amount: i < 6 ? "5.00" : "7.00", currency: "USD" } })).id);
    for (const sort of ["price", "-price", "-publishedAt"]) {
      const items = await all(`category=${slug}&sort=${sort}&limit=3`);
      expect(items.length, sort).toBe(added.size);
      expect(new Set(items.map((p) => p.id)), sort).toEqual(added);
    }
    const meanwhile = await all(`category=${slug}&limit=3`, () => s.addProduct(id));
    expect(meanwhile.map((p) => p.id).filter((x) => added.has(x))).toHaveLength(added.size);
    expect(new Set(meanwhile.map((p) => p.id)).size).toBe(meanwhile.length);
  });

  it("refuses unknown filters, odd prices and cursors that aren't its own", async () => {
    const forge = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const { id, slug } = await s.addCategory();
    await s.addProduct(id);
    await s.addProduct(id);
    const { nextCursor } = (await get(`/v1/products?category=${slug}&limit=1`)).body.page;
    const bad = [
      "colour=red", "sort=name", "limit=0", "limit=101", "minPrice=1", "minPrice=-1.00", "minPrice=1e3", "status=draft",
      "cursor=abc", `cursor=${forge(null)}`, `cursor=${forge(["-publishedAt", "now()", id])}`,
      `cursor=${nextCursor}&sort=price`, // a position in another list
    ];
    const cheapest = (await get(`/v1/products?category=${slug}&limit=1&sort=price`)).body.page.nextCursor;
    bad.push(`cursor=${cheapest}&sort=-price`);
    for (const query of bad) expect((await get(`/v1/products?${query}`)).status, query).toBe(400);
  });

  it("lists the categories in the shop's order", async () => {
    const [a, b] = [await s.addCategory("Zebra"), await s.addCategory("Ant")];
    await s.staff.call("PATCH", `/v1/admin/categories/${b.id}`, { position: 5 });
    const staffList = (await s.staff.call("GET", "/v1/admin/categories")).body.items;
    expect(staffList).toContainEqual(expect.objectContaining({ id: b.id, position: 5 }));
    const slugs = ((await get("/v1/categories")).body.items as { slug: string }[]).map((c) => c.slug);
    expect(slugs.indexOf(a.slug)).toBeLessThan(slugs.indexOf(b.slug));
  });
});

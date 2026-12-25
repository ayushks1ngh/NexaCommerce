import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { contractOf, Problem } from "@nexacommerce/service-kit";
import { startTestService, testDatabase } from "@nexacommerce/service-kit/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { deleteOldCarts } from "../src/carts.js";
import type { Catalog, Product } from "../src/catalog.js";
import { connect } from "../src/db/client.js";
import { carts, items } from "../src/db/schema.js";

const { db, close } = connect(testDatabase("cart").app);
/** What is for sale. `down` stands for a Product Service that can't be reached. */
const shop = { products: new Map<string, Product>(), down: false };
const catalog: Catalog = {
  async find(ids) {
    if (shop.down) throw new Problem(503, "CATALOG_UNAVAILABLE", "down");
    return new Map(ids.flatMap((id) => (shop.products.has(id) ? [[id, shop.products.get(id)!]] : [])));
  },
};
const sell = (amount = "10.00", name = "Mug") => {
  const id = randomUUID();
  shop.products.set(id, { id, name, slug: `p-${id}`, price: { amount, currency: "USD" }, image: null });
  return id;
};

let s: Awaited<ReturnType<typeof startTestService>>;
beforeAll(async () => void (s = await startTestService((options) => buildApp({ ...options, db, catalog }))));
afterAll(async () => {
  await s.stop();
  await close();
});
afterEach(() => void (shop.down = false));

const CART = "/v1/carts/current";
const customer = async (sub?: string) => {
  const { call, ...person } = await s.person({ sub });
  return {
    ...person, call,
    cart: async () => (await call("GET", CART)).body,
    put: (id: string, quantity: unknown, version?: number) =>
      call("PUT", `${CART}/items/${id}`, { quantity }, version === undefined ? {} : { "if-match": `"${version}"` }),
  };
};

describe("a cart", () => {
  it("starts empty, and looking at it stores nothing", async () => {
    const c = await customer();
    expect(await c.cart()).toEqual({ id: null, version: 0, items: [], estimatedTotal: { amount: "0.00", currency: "USD" }, current: true });
    expect(await db.select().from(carts).where(eq(carts.owner, c.sub))).toEqual([]);
  });

  it("holds products and adds up exactly", async () => {
    const c = await customer();
    const [a, b] = [sell("0.10"), sell("1234567.89")];
    await c.put(a, 3);
    const res = await c.put(b, 20);
    expect(res.status).toBe(200);
    expect(res.headers.etag).toBe('"2"');
    expect(res.body.items.map((i: { productId: string }) => i.productId)).toEqual([b, a]);
    expect(res.body.items[1]).toMatchObject({ quantity: 3, unitPrice: { amount: "0.10" }, lineTotal: { amount: "0.30" }, available: true, previousPrice: null });
    expect(res.body.estimatedTotal.amount).toBe("24691358.10");
    expect(await c.cart()).toEqual(res.body);
  });

  it("gives the same result when a request is repeated, also at the same time", async () => {
    const c = await customer();
    const id = sell();
    const results = await Promise.all(Array.from({ length: 8 }, () => c.put(id, 2)));
    expect(results.map((r) => r.status)).toEqual(Array(8).fill(200));
    expect((await c.cart()).items).toMatchObject([{ productId: id, quantity: 2 }]);
    for (let i = 0; i < 2; i++) expect((await c.call("DELETE", `${CART}/items/${id}`)).body.items).toEqual([]);
  });

  it("lets only one of two open pages save", async () => {
    const c = await customer();
    const id = sell();
    expect((await c.put(id, 1, 0)).status).toBe(200);
    const both = await Promise.all([c.put(id, 5, 1), c.put(id, 7, 1)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 412]);
    const { quantity } = (await c.cart()).items[0];
    expect(quantity).toBe(both[0]!.status === 200 ? 5 : 7);
    expect((await c.cart()).version).toBe(2); // the refused one left no trace
    expect((await c.call("DELETE", CART, undefined, { "if-match": '"1"' })).body.code).toBe("CHANGED_MEANWHILE");
    expect((await c.call("DELETE", CART, undefined, { "if-match": '"2"' })).body.items).toEqual([]);
  });

  it("has limits, also when many requests come at once", async () => {
    const c = await customer();
    const id = sell();
    for (const bad of [0, -1, 21, 1.5, "2", null]) expect((await c.put(id, bad)).status, String(bad)).toBe(422);
    const ids = Array.from({ length: 55 }, () => sell());
    const statuses = (await Promise.all(ids.map((p) => c.put(p, 1)))).map((r) => r.status);
    expect(statuses.filter((x) => x === 200)).toHaveLength(50);
    expect(statuses.filter((x) => x === 409)).toHaveLength(5);
    const cart = await c.cart();
    expect(cart.items).toHaveLength(50);
    expect((await c.put(cart.items[0].productId, 9)).status).toBe(200); // a full cart can still change
  });

  it("belongs to one person", async () => {
    const [a, b] = [await customer(), await customer()];
    const id = sell();
    await a.put(id, 1);
    expect((await b.cart()).items).toEqual([]);
    await b.call("DELETE", `${CART}/items/${id}`);
    await b.call("DELETE", CART);
    expect((await a.cart()).items).toHaveLength(1);
    expect((await a.call("GET", `/v1/carts/${b.sub}`)).status).toBe(404);
    for (const [method, url] of [["GET", CART], ["DELETE", CART], ["PUT", `${CART}/items/${id}`], ["DELETE", `${CART}/items/${id}`]] as const) {
      expect((await s.visitor.call(method, url, method === "PUT" ? { quantity: 1 } : undefined)).status).toBe(401);
    }
  });
});

describe("changes in the shop", () => {
  it("shows the current price and the one from before", async () => {
    const c = await customer();
    const id = sell("10.00");
    await c.put(id, 2);
    shop.products.get(id)!.price.amount = "12.50";
    expect((await c.cart()).items[0]).toMatchObject({ unitPrice: { amount: "12.50" }, lineTotal: { amount: "25.00" }, previousPrice: { amount: "10.00" } });
    // Whoever changes the quantity has seen the new price.
    expect((await c.put(id, 3)).body.items[0].previousPrice).toBeNull();
  });

  it("keeps a withdrawn product visible, but neither counts nor changes it", async () => {
    const c = await customer();
    const [gone, stays] = [sell("5.00", "Old Lamp"), sell("7.00")];
    await c.put(gone, 1);
    await c.put(stays, 1);
    shop.products.delete(gone);
    const cart = await c.cart();
    expect(cart.items[1]).toMatchObject({ name: "Old Lamp", available: false, slug: null });
    expect(cart.estimatedTotal.amount).toBe("7.00");
    expect((await c.put(gone, 2)).body.code).toBe("PRODUCT_UNAVAILABLE");
    expect((await c.call("DELETE", `${CART}/items/${gone}`)).body.items).toHaveLength(1);
  });

  it("refuses what was never for sale", async () => {
    const c = await customer();
    expect(await c.put(randomUUID(), 1)).toMatchObject({ status: 409, body: { code: "PRODUCT_UNAVAILABLE" } });
    expect((await c.put("not-an-id", 1)).status).toBe(400);
    expect((await c.cart()).version).toBe(0);
  });

  it("stays usable while the Product Service is down", async () => {
    const c = await customer();
    const id = sell("10.00", "Mug");
    await c.put(id, 1);
    shop.down = true;
    expect(await c.cart()).toMatchObject({ current: false, estimatedTotal: { amount: "10.00" }, items: [{ name: "Mug", available: true }] });
    expect((await c.put(id, 4)).body).toMatchObject({ items: [{ quantity: 4 }], estimatedTotal: { amount: "40.00" } });
    expect(await c.put(sell(), 1)).toMatchObject({ status: 503, body: { code: "CATALOG_UNAVAILABLE" } });
    expect((await c.call("DELETE", `${CART}/items/${id}`)).body.items).toEqual([]);
  });
});

describe("keeping data", () => {
  it("forgets carts after 90 days, whether or not the clean-up ran", async () => {
    const [old, recent] = [await customer(), await customer()];
    const id = sell();
    for (const c of [old, recent]) await c.put(id, 1);
    const age = (sub: string, days: number) =>
      db.update(carts).set({ updatedAt: sql`now() - make_interval(days => ${days})` }).where(eq(carts.owner, sub));
    await age(old.sub, 91);
    await age(recent.sub, 89);
    expect((await old.cart()).items).toEqual([]);
    expect((await recent.cart()).items).toHaveLength(1);
    const other = sell();
    expect((await old.put(other, 1)).body.items).toMatchObject([{ productId: other }]); // the old item doesn't come back
    await age(old.sub, 91);
    expect(await deleteOldCarts(db)).toBe(1);
    const orphans = await db.select().from(items).leftJoin(carts, eq(items.cartId, carts.id)).where(sql`${carts.id} is null`);
    expect(orphans).toEqual([]);
    expect((await recent.cart()).items).toHaveLength(1);
  });

  it("logs neither people nor products", async () => {
    const c = await customer();
    const id = sell("1.00", "Private Thing");
    await c.put(id, 1);
    shop.down = true;
    await c.cart();
    const log = s.log.join("\n");
    expect(log).toContain("product service unavailable");
    for (const secret of [c.sub, c.token, id, "Private Thing"]) expect(log).not.toContain(secret);
  });
});

it("matches the published contract", async () => {
  const file = JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"));
  expect(await contractOf(s.app), "run `npm run openapi`").toEqual(file);
});

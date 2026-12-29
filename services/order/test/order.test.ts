import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { contractOf, Problem } from "@nexacommerce/service-kit";
import { startTestService, testDatabase } from "@nexacommerce/service-kit/testing";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { connect } from "../src/db/client.js";
import { fakePayments, items, orders } from "../src/db/schema.js";
import type { Neighbours, Product } from "../src/neighbours.js";
import { settlePending, settleStock } from "../src/orders.js";
import { fakePaymentProvider } from "../src/payments.js";
import type { Stock, Wanted } from "../src/stock.js";

const { db, close } = connect(testDatabase("order").app);
const provider = fakePaymentProvider(db);
/** Payments, which a test can count or break. */
const payments = { ...provider, calls: 0 };
payments.pay = (...args) => (payments.calls++, provider.pay(...args));

type Line = { productId: string; name: string; quantity: number };
type Account = { id: string; suspended: boolean; addressId: string; cart: { id: string; version: number; items: Line[] } };
/** The other services, in memory. They know people by their token. */
const world = { accounts: new Map<string, Account>(), products: new Map<string, Product>(), down: new Set<string>() };
const up = (name: string) => {
  if (world.down.has(name)) throw new Problem(503, "CHECKOUT_UNAVAILABLE", "down");
};
const home = { recipientName: "Casey Customer", line1: "1 Main Street", line2: null, city: "Springfield", region: "IL", postalCode: "62701", countryCode: "US" };
const neighbours: Neighbours = {
  async customerId({ authorization }) {
    up("users");
    const account = world.accounts.get(authorization)!;
    if (account.suspended) throw new Problem(403, "ACCOUNT_SUSPENDED", "suspended");
    return account.id;
  },
  async address(id, { authorization }) {
    up("users");
    return world.accounts.get(authorization)!.addressId === id ? home : null;
  },
  async cart({ authorization }) {
    up("carts");
    return structuredClone(world.accounts.get(authorization)!.cart);
  },
  async emptyCart(version, { authorization }) {
    up("emptying");
    const { cart } = world.accounts.get(authorization)!;
    if (cart.version === version) Object.assign(cart, { version: version + 1, items: [] });
  },
  async products(ids) {
    up("products");
    return new Map(ids.flatMap((id) => (world.products.has(id) ? [[id, structuredClone(world.products.get(id)!)]] : [])));
  },
};
/** Stock, in memory: what there is, and what each order got. */
const shelf = { left: new Map<string, number>(), orders: new Map<string, { status: "held" | "sold" | "back"; items: Wanted[] }>() };
const move = (items: Wanted[], sign: number) => items.forEach((i) => shelf.left.set(i.productId, shelf.left.get(i.productId)! + sign * i.quantity));
const stock: Stock = {
  async available(ids) {
    up("inventory");
    return new Map(ids.map((id) => [id, shelf.left.get(id) ?? 0]));
  },
  async hold(id, items) {
    up("inventory");
    if (shelf.orders.get(id)?.status === "held") return;
    if (shelf.orders.get(id)?.status === "sold") throw new Problem(503, "CHECKOUT_UNAVAILABLE", "closed");
    if (items.some((i) => shelf.left.get(i.productId)! < i.quantity)) throw new Problem(409, "OUT_OF_STOCK", "");
    move(items, -1);
    shelf.orders.set(id, { status: "held", items });
  },
  async sell(id) {
    up("settling");
    shelf.orders.get(id)!.status = "sold";
  },
  async giveBack(id) {
    up("settling");
    const order = shelf.orders.get(id)!;
    if (order.status === "held") move(order.items, 1);
    order.status = "back";
  },
  heldFor: async () => [...shelf.orders].filter(([, o]) => o.status === "held").map(([id]) => id),
};
const cleanUp = () => settleStock(db, stock, 0, () => {});
const sell = (amount: string) => {
  const id = randomUUID();
  shelf.left.set(id, 100);
  world.products.set(id, { id, sku: `S-${id.slice(0, 4)}`, name: "Mug", price: { amount, currency: "USD" } });
  return id;
};

let s: Awaited<ReturnType<typeof startTestService>>;
beforeAll(async () => void (s = await startTestService((o) => buildApp({ ...o, db, neighbours, payments, stock }))));
afterAll(async () => {
  await s.stop();
  await close();
});
afterEach(() => world.down.clear());

/** Somebody with an address and a cart: by default 3 × 10.00, so 35.00 with shipping. */
async function customer(lines: [string, number][] = [["10.00", 3]]) {
  const { call, sub, token } = await s.person();
  const account: Account = {
    id: randomUUID(), suspended: false, addressId: randomUUID(),
    cart: { id: randomUUID(), version: 4, items: lines.map(([amount, quantity]) => ({ productId: sell(amount), name: "Mug", quantity })) },
  };
  world.accounts.set(`Bearer ${token}`, account);
  const order = (changes: object = {}, key: string = randomUUID()) =>
    call(
      "POST", "/v1/orders",
      { cartVersion: 4, total: { amount: "35.00", currency: "USD" }, addressId: account.addressId, paymentMethod: "test_approve", ...changes },
      { "idempotency-key": key },
    );
  return { sub, call, account, order, stored: () => db.select().from(orders).where(eq(orders.owner, sub)) };
}
const staff = (...permissions: string[]) => s.person({ claims: { permissions } });
const statuses = (order: { timeline: { status: string }[] }) => order.timeline.map((e) => e.status);

describe("the price", () => {
  it.each([
    ["49.99", 1, "5.00", "54.99"],
    ["50.00", 1, "0.00", "50.00"],
    ["0.10", 3, "5.00", "5.30"],
  ])("%s × %i has shipping %s", async (amount, quantity, shipping, total) => {
    const { call } = await customer([[amount, quantity]]);
    expect((await call("GET", "/v1/checkout")).body).toMatchObject({ cartVersion: 4, shipping: { amount: shipping }, total: { amount: total, currency: "USD" } });
  });

  it("can't be given for an empty cart, or with something withdrawn in it", async () => {
    const c = await customer([]);
    expect((await c.call("GET", "/v1/checkout")).body).toMatchObject({ status: 409, code: "CART_EMPTY" });
    const d = await customer();
    world.products.clear();
    expect((await d.call("GET", "/v1/checkout")).body).toMatchObject({ status: 409, code: "PRODUCT_UNAVAILABLE" });
  });
});

describe("ordering", () => {
  it("takes a snapshot, takes the payment and empties the cart", async () => {
    const c = await customer([["10.00", 1], ["20.00", 1]]);
    const [first] = c.account.cart.items;
    const { status, headers, body } = await c.order();
    expect(status).toBe(201);
    expect(headers.location).toBe(`/v1/orders/${body.id}`);
    expect(body).toMatchObject({
      status: "confirmed", subtotal: { amount: "30.00" }, shipping: { amount: "5.00" }, total: { amount: "35.00" }, address: home,
      items: [{ productId: first!.productId, name: "Mug", quantity: 1, unitPrice: { amount: "10.00" } }, { lineTotal: { amount: "20.00" } }],
    });
    expect(body.reference).toMatch(/^NX-[2-9A-HJKMNP-TV-Z]{10}$/);
    expect(statuses(body)).toEqual(["pending_payment", "confirmed"]);
    expect(c.account.cart.items).toEqual([]);

    // Later changes in the catalog don't reach it.
    world.products.set(first!.productId, { id: first!.productId, sku: "X", name: "Other", price: { amount: "99.00", currency: "USD" } });
    expect((await c.call("GET", `/v1/orders/${body.id}`)).body).toEqual(body);
    expect((await c.stored())[0]!.customerId).toBe(c.account.id);
  });

  it("happens once, however often the same request arrives", async () => {
    const c = await customer();
    const key = randomUUID();
    const before = payments.calls;
    const results = await Promise.all(Array.from({ length: 8 }, () => c.order({}, key)));
    results.push(await c.order({}, key)); // the cart is empty by now
    expect(results.map((r) => r.status)).toEqual(Array(9).fill(201));
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect(await c.stored()).toHaveLength(1);
    expect(payments.calls - before).toBe(1);
  });

  it("refuses a key that was used for something else, but only the same person's", async () => {
    const [c, d] = [await customer(), await customer()];
    const key = randomUUID();
    await c.order({}, key);
    expect((await c.order({ paymentMethod: "test_decline" }, key)).body).toMatchObject({ status: 409, code: "KEY_REUSED" });
    expect((await d.order({}, key)).status).toBe(201);
  });

  it("sells a cart once, also from two pages at the same time", async () => {
    const c = await customer();
    const results = await Promise.all([c.order(), c.order(), c.order()]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await c.stored()).toHaveLength(1);
  });

  it("can't sell the cart again when it could not be emptied", async () => {
    const c = await customer();
    world.down.add("emptying");
    expect((await c.order()).body.status).toBe("confirmed");
    expect((await c.order()).body).toMatchObject({ status: 409, code: "ALREADY_ORDERED" });
  });

  it("changes nothing when the total or the cart isn't what the customer saw", async () => {
    const c = await customer();
    const changed = { status: 409, code: "CART_CHANGED" };
    expect((await c.order({ cartVersion: 3 })).body).toMatchObject(changed);
    expect((await c.order({ total: { amount: "34.99", currency: "USD" } })).body).toMatchObject(changed);
    world.products.get(c.account.cart.items[0]!.productId)!.price.amount = "10.01";
    expect((await c.order()).body).toMatchObject(changed);
    expect(await c.stored()).toEqual([]);
    expect(c.account.cart.items).toHaveLength(1);
  });

  it("needs an address of the customer, and an account in good standing", async () => {
    const [c, other] = [await customer(), await customer()];
    expect((await c.order({ addressId: other.account.addressId })).body).toMatchObject({ status: 422, errors: [{ field: "addressId" }] });
    c.account.suspended = true;
    expect((await c.order()).body).toMatchObject({ status: 403, code: "ACCOUNT_SUSPENDED" });
    expect(await c.stored()).toEqual([]);
  });

  it.each(["users", "carts", "products", "inventory"])("isn't possible without %s, and leaves nothing behind", async (name) => {
    const c = await customer();
    world.down.add(name);
    expect((await c.order()).body).toMatchObject({ status: 503, code: "CHECKOUT_UNAVAILABLE" });
    expect(await c.stored()).toEqual([]);
    world.down.clear();
    expect((await c.order()).status).toBe(201);
  });

  it("refuses requests that aren't well-formed", async () => {
    const c = await customer();
    expect((await c.order({}, "not-a-uuid")).status).toBe(400);
    for (const bad of [{ paymentMethod: "cash" }, { total: { amount: "35", currency: "USD" } }, { total: { amount: "35.00", currency: "EUR" } }, { status: "confirmed" }]) {
      expect((await c.order(bad)).status, JSON.stringify(bad)).toBe(422);
    }
    expect(await c.stored()).toEqual([]);
  });
});

describe("stock", () => {
  const left = (productId: string) => shelf.left.get(productId);

  it("is sold with the order, once", async () => {
    const c = await customer();
    const id = c.account.cart.items[0]!.productId;
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 5 }, () => c.order({}, key)));
    expect(shelf.orders.get(results[0]!.body.id)!.status).toBe("sold");
    expect(left(id)).toBe(97);
  });

  it("that is missing is shown before ordering, and stops the order", async () => {
    const c = await customer();
    const { productId } = c.account.cart.items[0]!;
    shelf.left.set(productId, 2);
    expect((await c.call("GET", "/v1/checkout")).body.items).toMatchObject([{ quantity: 3, available: 2 }]);
    expect((await c.order()).body).toMatchObject({ status: 409, code: "OUT_OF_STOCK" });
    expect(await c.stored()).toEqual([]);
    shelf.left.set(productId, 3);
    expect((await c.order()).status).toBe(201);
  });

  it("comes back when the payment is declined", async () => {
    const c = await customer();
    const { productId } = c.account.cart.items[0]!;
    await c.order({ paymentMethod: "test_decline" });
    expect(left(productId)).toBe(100);
  });

  it("stays held as long as the payment is open, however long that takes", async () => {
    const c = await customer();
    const { id } = (await c.order({ paymentMethod: "test_timeout" })).body;
    await cleanUp();
    expect(shelf.orders.get(id)!.status).toBe("held");
    await settlePending(db, provider, 0, () => {});
    await cleanUp();
    expect(shelf.orders.get(id)!.status).toBe("sold");
  });

  it("is settled later when the Inventory Service was away", async () => {
    const [paid, declined] = [await customer(), await customer()];
    world.down.add("settling");
    const a = (await paid.order()).body;
    const b = (await declined.order({ paymentMethod: "test_decline" })).body;
    expect([a.status, b.status]).toEqual(["confirmed", "payment_failed"]);
    const failed: string[] = [];
    await settleStock(db, stock, 0, (id) => failed.push(id));
    expect(failed).toEqual(expect.arrayContaining([a.id, b.id]));
    world.down.clear();
    await cleanUp();
    expect([a, b].map(({ id }) => shelf.orders.get(id)!.status)).toEqual(["sold", "back"]);
  });

  it("held for an order that never came to be is given back", async () => {
    const c = await customer();
    const { productId } = c.account.cart.items[0]!;
    // Two pages at once: both hold stock, one gets the cart.
    await Promise.all([c.order(), c.order()]);
    await cleanUp();
    expect(left(productId)).toBe(97);
    expect([...shelf.orders.values()].filter((o) => o.status === "held" && o.items[0]!.productId === productId)).toEqual([]);
  });
});

describe("a payment", () => {
  it("that is declined keeps the cart, which can be ordered again", async () => {
    const c = await customer();
    const declined = await c.order({ paymentMethod: "test_decline" });
    expect(declined).toMatchObject({ status: 201, body: { status: "payment_failed" } });
    expect(c.account.cart.items).toHaveLength(1);
    expect((await c.order()).body.status).toBe("confirmed");
  });

  it("without an answer leaves the order open until the provider can tell", async () => {
    const c = await customer();
    const { body } = await c.order({ paymentMethod: "test_timeout" });
    expect(body.status).toBe("pending_payment");
    expect(c.account.cart.items).toEqual([]);
    await settlePending(db, provider, 60, () => {}); // could still be on its way
    expect((await c.stored())[0]!.status).toBe("pending_payment");
    await Promise.all([settlePending(db, provider, 0, () => {}), settlePending(db, provider, 0, () => {})]);
    expect(statuses((await c.call("GET", `/v1/orders/${body.id}`)).body)).toEqual(["pending_payment", "confirmed"]);
  });

  it("that never reached the provider is closed, and can't be taken later", async () => {
    const c = await customer();
    const { body } = await c.order({ paymentMethod: "test_timeout" });
    await db.delete(fakePayments).where(eq(fakePayments.orderId, body.id)); // as after a crash
    await settlePending(db, provider, 0, () => {});
    expect((await c.stored())[0]!.status).toBe("payment_failed");
    expect(await provider.pay(body.id, "35.00", "test_approve")).toBe("declined");
  });

  it("that can't be looked up doesn't hold up the others", async () => {
    const [a, b] = [await customer(), await customer()];
    const first = (await a.order({ paymentMethod: "test_timeout" })).body.id;
    await b.order({ paymentMethod: "test_timeout" });
    await settlePending(db, { ...provider, settle: (id) => (id === first ? Promise.reject(new Error("down")) : provider.settle(id)) }, 0, () => {});
    expect((await a.stored())[0]!.status).toBe("pending_payment");
    expect((await b.stored())[0]!.status).toBe("confirmed");
  });
});

describe("order history", () => {
  it("shows a customer their own orders only", async () => {
    const [c, other] = [await customer(), await customer()];
    const { id } = (await c.order()).body;
    expect((await other.call("GET", `/v1/orders/${id}`)).body).toMatchObject({ status: 404, code: "ORDER_NOT_FOUND" });
    expect((await other.call("GET", "/v1/orders")).body.items).toEqual([]);
    expect((await s.visitor.call("GET", `/v1/orders/${id}`)).status).toBe(401);
    expect((await c.call("GET", "/v1/orders")).body.items).toMatchObject([{ id, itemCount: 3, total: { amount: "35.00" } }]);
  });

  it("comes in pages, the newest first", async () => {
    const c = await customer();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.unshift((await c.order({ paymentMethod: "test_decline" })).body.id);
    const seen: string[] = [];
    for (let cursor = ""; ; ) {
      const { items, page } = (await c.call("GET", `/v1/orders?limit=2${cursor}`)).body;
      seen.push(...items.map((o: { id: string }) => o.id));
      if (!page.hasMore) break;
      cursor = `&cursor=${page.nextCursor}`;
    }
    expect(seen).toEqual(ids);
  });
});

describe("staff", () => {
  it("need the permission for each thing", async () => {
    const c = await customer();
    const { id } = (await c.order()).body;
    const [reader, writer] = [await staff("orders:read"), await staff("orders:write")];
    for (const [who, read, write] of [[c, 403, 403], [reader, 200, 403], [writer, 403, 200]] as const) {
      expect((await who.call("GET", "/v1/admin/orders")).status).toBe(read);
      expect((await who.call("GET", `/v1/admin/orders/${id}`)).status).toBe(read);
      expect((await who.call("POST", `/v1/admin/orders/${id}/transitions`, { status: "shipped" })).status).toBe(write);
    }
  });

  it("find an order by its reference or status", async () => {
    const c = await customer();
    const { id, reference } = (await c.order({ paymentMethod: "test_decline" })).body;
    const { call } = await staff("orders:read");
    const search = async (query: string) => (await call("GET", `/v1/admin/orders?${query}`)).body.items.map((o: { id: string }) => o.id);
    expect(await search(`reference=${reference.toLowerCase()}`)).toEqual([id]);
    expect(await search("status=payment_failed&limit=100")).toContain(id);
    expect(await search("status=confirmed&limit=100")).not.toContain(id);
  });

  it("move a paid order forward one step at a time, and it is on record who did", async () => {
    const c = await customer();
    const { id } = (await c.order()).body;
    const { call, sub } = await staff("orders:read", "orders:write");
    const to = (status: string) => call("POST", `/v1/admin/orders/${id}/transitions`, { status });
    expect((await to("delivered")).body).toMatchObject({ status: 409, code: "NOT_POSSIBLE" });
    expect((await to("confirmed")).status).toBe(422); // only a payment does that
    // Clicked by several people at once.
    expect((await Promise.all([to("shipped"), to("shipped"), to("shipped")])).map((r) => r.status)).toEqual([200, 200, 200]);
    const { body } = await to("delivered");
    expect(body).toMatchObject({ status: "delivered", version: 4, nextStatuses: [], customerId: c.account.id });
    expect(body.timeline.map((e: { status: string; actor: string }) => [e.status, e.actor])).toEqual([
      ["pending_payment", c.sub], ["confirmed", null], ["shipped", sub], ["delivered", sub],
    ]);
    expect((await to("shipped")).status).toBe(409);
    expect(JSON.stringify((await c.call("GET", `/v1/orders/${id}`)).body)).not.toContain(sub);
  });

  it("can't ship what isn't paid", async () => {
    const { call } = await staff("orders:write");
    for (const paymentMethod of ["test_decline", "test_timeout"]) {
      const { id } = (await (await customer()).order({ paymentMethod })).body;
      expect((await call("POST", `/v1/admin/orders/${id}/transitions`, { status: "shipped" })).status).toBe(409);
    }
  });
});

it("the database refuses an order that doesn't add up", async () => {
  const c = await customer();
  const { id } = (await c.order()).body;
  await expect(db.update(orders).set({ total: "1.00" }).where(eq(orders.id, id))).rejects.toThrow();
  await expect(db.update(items).set({ quantity: 9 }).where(eq(items.orderId, id))).rejects.toThrow();
});

it("keeps names and addresses out of the logs", async () => {
  await (await customer()).order({ paymentMethod: "test_timeout" });
  expect(s.log.join()).toContain("payment outcome unknown");
  expect(s.log.join()).not.toMatch(/Casey|Main Street|Bearer/);
});

it("matches the published contract", async () => {
  const file = JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"));
  expect(await contractOf(s.app), "run `npm run openapi`").toEqual(file);
});

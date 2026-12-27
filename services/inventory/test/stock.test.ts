import { randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { asService, contractOf, loadServiceKey } from "@nexacommerce/service-kit";
import { startTestService, testDatabase } from "@nexacommerce/service-kit/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { connect } from "../src/db/client.js";
import { movements, reservations, stock } from "../src/db/schema.js";

const KEY = "k".repeat(32);
const { db, close } = connect(testDatabase("inventory").app);
let s: Awaited<ReturnType<typeof startTestService>>;
beforeAll(async () => void (s = await startTestService((o) => buildApp({ ...o, db, serviceKey: KEY }))));
afterAll(async () => {
  await s.stop();
  await close();
});

type Method = "GET" | "PUT" | "POST";
/** As the Order Service. */
const internal = (method: Method, path: string, body?: object, authorization = asService(KEY)) =>
  s.visitor.call(method, `/internal${path}`, body, { authorization });
const hold = (id: string, ...items: [string, number][]) =>
  internal("PUT", `/reservations/${id}`, { items: items.map(([productId, quantity]) => ({ productId, quantity })) });
const finish = (id: string, how: "commit" | "release") => internal("POST", `/reservations/${id}/${how}`);
const staff = (...permissions: string[]) => s.person({ claims: { permissions } });
const adjust = async (id: string, body: object, key: string = randomUUID()) =>
  (await staff("inventory:write")).call("POST", `/v1/admin/stock/${id}/adjustments`, body, { "idempotency-key": key });
const level = async (id: string) => {
  const { onHand, reserved, available } = (await internal("GET", `/stock?ids=${id}`)).body.items[0];
  return [onHand, reserved, available];
};
/** A new product, of which there are `n`. */
async function product(n: number) {
  const id = randomUUID();
  if (n > 0) expect((await adjust(id, { change: n, reason: "received" })).status).toBe(200);
  return id;
}

describe("holding stock", () => {
  it("promises it, then sells it or gives it back", async () => {
    const id = await product(10);
    const [sold, cancelled] = [randomUUID(), randomUUID()];
    expect((await hold(sold, [id, 3])).body).toEqual({ status: "held" });
    await hold(cancelled, [id, 2]);
    expect(await level(id)).toEqual([10, 5, 5]);
    await finish(sold, "commit");
    expect(await level(id)).toEqual([7, 2, 5]);
    await finish(cancelled, "release");
    expect(await level(id)).toEqual([7, 0, 7]);
  });

  it("holds all or nothing, and says what is missing", async () => {
    const [a, b, never] = [await product(5), await product(1), randomUUID()];
    const { body } = await hold(randomUUID(), [a, 2], [b, 2], [never, 1]);
    expect(body).toMatchObject({ status: 409, code: "OUT_OF_STOCK" });
    expect(new Map(body.errors.map((e: { field: string; message: string }) => [e.field, e.message]))).toEqual(
      new Map([[b, "Available: 1"], [never, "Available: 0"]]),
    );
    expect(await level(a)).toEqual([5, 0, 5]);
  });

  it("counts a repeated request once, also at the same time", async () => {
    const id = await product(10);
    const order = randomUUID();
    const all = (work: () => ReturnType<typeof hold>) => Promise.all(Array.from({ length: 6 }, work));
    expect((await all(() => hold(order, [id, 4]))).map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(await level(id)).toEqual([10, 4, 6]);
    expect((await all(() => finish(order, "commit"))).map((r) => r.status)).toEqual(Array(6).fill(200));
    expect(await level(id)).toEqual([6, 0, 6]);
  });

  it("doesn't change a reservation, or bring a used one back", async () => {
    const id = await product(10);
    const order = randomUUID();
    await hold(order, [id, 1]);
    expect((await hold(order, [id, 2])).body.code).toBe("RESERVATION_DIFFERS");
    await finish(order, "commit");
    expect((await hold(order, [id, 1])).body.code).toBe("RESERVATION_CLOSED");
    expect((await finish(order, "release")).body.code).toBe("RESERVATION_CLOSED");
    expect((await finish(randomUUID(), "release")).status).toBe(404);
    expect(await level(id)).toEqual([9, 0, 9]);
  });

  it("can hold again what was given back, and sell it late if it is still there", async () => {
    const id = await product(3);
    const [again, late, other] = [randomUUID(), randomUUID(), randomUUID()];
    await hold(again, [id, 1]);
    await finish(again, "release");
    expect((await hold(again, [id, 2])).status).toBe(200);
    expect(await level(id)).toEqual([3, 2, 1]);
    await finish(again, "release");

    await hold(late, [id, 2]);
    await finish(late, "release");
    await hold(other, [id, 2]);
    expect((await finish(late, "commit")).body.code).toBe("OUT_OF_STOCK"); // promised to another order
    await finish(other, "release");
    expect((await finish(late, "commit")).status).toBe(200);
    expect(await level(id)).toEqual([1, 0, 1]);
  });

  it("refuses requests that make no sense", async () => {
    const id = await product(5);
    for (const items of [[], [[id, 0]], [[id, 1.5]], [[id, 1], [id, 1]], [[id, 1], [id.toUpperCase(), 1]]] as [string, number][][]) {
      expect((await hold(randomUUID(), ...items)).status, JSON.stringify(items)).toBe(422);
    }
    expect(await level(id)).toEqual([5, 0, 5]);
  });

  it("lists what is held for too long", async () => {
    const id = await product(5);
    const [old, recent, done] = [randomUUID(), randomUUID(), randomUUID()];
    for (const order of [old, recent, done]) await hold(order, [id, 1]);
    await finish(done, "release");
    for (const order of [old, done]) await db.update(reservations).set({ heldAt: sql`now() - interval '1 minute'` }).where(eq(reservations.id, order));
    const { ids } = (await internal("GET", "/reservations?heldForSeconds=30")).body;
    expect(ids).toContain(old);
    expect(ids).not.toContain(recent);
    expect(ids).not.toContain(done);
  });
});

describe("many buyers at once", () => {
  it("never sells more than there is", async () => {
    const id = await product(7);
    const results = await Promise.all(Array.from({ length: 30 }, () => hold(randomUUID(), [id, 1])));
    expect(results.filter((r) => r.status === 200)).toHaveLength(7);
    expect(results.filter((r) => r.body.code === "OUT_OF_STOCK")).toHaveLength(23);
    expect(await level(id)).toEqual([7, 7, 0]);
  });

  it("stays correct when everything happens at the same time", async () => {
    // Several products in random sequence, so that wrong locking would deadlock.
    const ids = await Promise.all([20, 20, 20, 20].map(product));
    await Promise.all(
      Array.from({ length: 60 }, async (_, i) => {
        const order = randomUUID();
        const items = ids.toSorted(() => randomInt(3) - 1).slice(0, 1 + randomInt(4)).map((id): [string, number] => [id, 1 + randomInt(3)]);
        const held = await hold(order, ...items);
        expect([200, 409]).toContain(held.status);
        if (held.status === 200 && i % 4) expect((await finish(order, i % 2 ? "commit" : "release")).status).toBe(200);
        if (i % 10 === 0) expect([200, 409]).toContain((await adjust(ids[0]!, { change: -1, reason: "lost" })).status);
      }),
    );
    for (const id of ids) {
      const [onHand, reserved] = (await level(id)) as [number, number];
      const [row] = await db.execute<{ moved: number; held: number }>(sql`select
        (select sum(change)::int from movements where product_id = ${id}) as moved,
        (select coalesce(sum(quantity), 0)::int from reservation_items i join reservations r on r.id = i.reservation_id
          where r.status = 'held' and i.product_id = ${id}) as held`);
      expect(row).toMatchObject({ moved: onHand, held: reserved });
      expect(reserved).toBeLessThanOrEqual(onHand);
    }
  });

  it("is also prevented by the database", async () => {
    const id = await product(1);
    await expect(db.update(stock).set({ reserved: 2 }).where(eq(stock.productId, id))).rejects.toThrow();
    await expect(db.update(stock).set({ onHand: -1 }).where(eq(stock.productId, id))).rejects.toThrow();
  });
});

describe("staff", () => {
  it("change stock with a reason, on record with their name", async () => {
    const id = await product(0);
    const { call, sub } = await staff("inventory:read", "inventory:write");
    const change = (body: object) => call("POST", `/v1/admin/stock/${id}/adjustments`, body, { "idempotency-key": randomUUID() });
    await change({ change: 10, reason: "received", note: "Delivery 7" });
    const { body } = await change({ change: -2, reason: "damaged" });
    expect(body).toMatchObject({
      onHand: 8, available: 8,
      movements: [{ change: -2, onHand: 8, reason: "damaged", note: null, actor: sub }, { change: 10, onHand: 10, note: "Delivery 7", orderId: null }],
    });
    const order = randomUUID();
    await hold(order, [id, 5]);
    await finish(order, "commit");
    expect((await call("GET", `/v1/admin/stock/${id}`)).body.movements[0]).toMatchObject({ change: -5, onHand: 3, reason: "sold", actor: null, orderId: order });
  });

  it("can't take away what is promised to orders", async () => {
    const id = await product(5);
    await hold(randomUUID(), [id, 3]);
    expect((await adjust(id, { change: -3, reason: "lost" })).body).toMatchObject({ status: 409, code: "NOT_ENOUGH_STOCK", detail: expect.stringContaining("Only 2") });
    expect((await adjust(id, { change: -2, reason: "lost" })).status).toBe(200);
  });

  it("change it once per request, and a key belongs to one change", async () => {
    const id = await product(0);
    const { call } = await staff("inventory:write");
    const key = { "idempotency-key": randomUUID() };
    const path = `/v1/admin/stock/${id}/adjustments`;
    const body = { change: 5, reason: "received" };
    expect((await Promise.all(Array.from({ length: 5 }, () => call("POST", path, body, key)))).map((r) => r.status)).toEqual(Array(5).fill(200));
    expect(await level(id)).toEqual([5, 0, 5]);
    expect((await call("POST", path, { ...body, change: 6 }, key)).body.code).toBe("KEY_REUSED");
  });

  it("can't send nonsense, or claim that something was sold", async () => {
    const id = randomUUID();
    for (const body of [{ change: 0, reason: "received" }, { change: 1.5, reason: "received" }, { change: 1, reason: "sold" }, { change: 100_001, reason: "received" }, { change: 1 }, { change: 1, reason: "lost", note: " " }]) {
      expect((await adjust(id, body)).status, JSON.stringify(body)).toBe(422);
    }
    expect((await adjust(id, { change: 1, reason: "received" }, "x")).status).toBe(400);
    expect(await db.select().from(movements).where(eq(movements.productId, id))).toEqual([]);
  });

  it("need the permission for each thing", async () => {
    const id = await product(1);
    const [customer, reader, writer] = [await staff(), await staff("inventory:read"), await staff("inventory:write")];
    for (const [who, read, write] of [[customer, 403, 403], [reader, 200, 403], [writer, 403, 200]] as const) {
      expect((await who.call("GET", `/v1/admin/stock?ids=${id}`)).status).toBe(read);
      expect((await who.call("GET", `/v1/admin/stock/${id}`)).status).toBe(read);
      const change = await who.call("POST", `/v1/admin/stock/${id}/adjustments`, { change: 1, reason: "received" }, { "idempotency-key": randomUUID() });
      expect(change.status).toBe(write);
    }
  });
});

describe("who may ask", () => {
  it("tells everyone whether something is there, but not how much", async () => {
    const [none, few, many] = [await product(0), await product(5), await product(6)];
    expect((await s.visitor.call("GET", `/v1/stock?ids=${none},${few},${many},${few.toUpperCase()}`)).body.items).toEqual([
      { productId: none, availability: "out_of_stock", left: 0 },
      { productId: few, availability: "low", left: 5 },
      { productId: many, availability: "in_stock", left: null },
    ]);
    for (const ids of ["", "x", `${none},`]) expect((await s.visitor.call("GET", `/v1/stock?ids=${ids}`)).status).toBe(400);
  });

  it("lets only services with the key hold and sell", async () => {
    const id = await product(5);
    const person = await staff("inventory:read", "inventory:write");
    const body = { items: [{ productId: id, quantity: 1 }] };
    const bad = [undefined, `Bearer ${person.token}`, `Bearer ${KEY}`, "ServiceKey ", asService("k".repeat(31)), asService("x".repeat(32))];
    for (const authorization of bad) {
      const headers = authorization === undefined ? {} : { authorization };
      for (const [method, path] of [["PUT", ""], ["POST", "/commit"], ["POST", "/release"]] as const) {
        expect((await s.visitor.call(method, `/internal/reservations/${randomUUID()}${path}`, body, headers)).status, authorization).toBe(401);
      }
      for (const path of ["stock?ids=" + id, "reservations?heldForSeconds=1"]) {
        expect((await s.visitor.call("GET", `/internal/${path}`, undefined, headers)).status).toBe(401);
      }
    }
    // The key isn't a person either.
    expect((await s.visitor.call("GET", `/v1/admin/stock/${id}`, undefined, { authorization: asService(KEY) })).status).toBe(401);
    expect(await level(id)).toEqual([5, 0, 5]);
    expect(s.log.join()).not.toContain(KEY);
  });

  it("doesn't start with a weak key", () => {
    expect(loadServiceKey({ SERVICE_KEY: KEY })).toBe(KEY);
    for (const SERVICE_KEY of [undefined, "", "short", "a key with spaces in it, but long enough"]) {
      expect(() => loadServiceKey({ SERVICE_KEY })).toThrow("SERVICE_KEY");
    }
  });
});

it("matches the published contract", async () => {
  const file = JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"));
  expect(await contractOf(s.app), "run `npm run openapi`").toEqual(file);
});

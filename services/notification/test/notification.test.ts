import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { contractOf, Problem } from "@nexacommerce/service-kit";
import { type Event, newEvent } from "@nexacommerce/service-kit/messaging";
import { startTestService, testDatabase } from "@nexacommerce/service-kit/testing";
import { afterAll, beforeAll, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { connect } from "../src/db/client.js";
import { store } from "../src/notifications.js";

const { db, close } = connect(testDatabase("notification").app);
/** The User Service, in memory: whose token is whose. */
const people = new Map<string, string>();
const customerId = async (authorization: string) => {
  const id = people.get(authorization);
  if (!id) throw new Problem(403, "ACCOUNT_SUSPENDED", "");
  return id;
};
let s: Awaited<ReturnType<typeof startTestService>>;
beforeAll(async () => void (s = await startTestService((o) => buildApp({ ...o, db, customerId }))));
afterAll(async () => {
  await s.stop();
  await close();
});

async function customer() {
  const { call, token } = await s.person();
  const id = randomUUID();
  people.set(`Bearer ${token}`, id);
  return { id, token, call, list: async (query = "") => (await call("GET", `/v1/notifications${query}`)).body };
}
const about = (customer: string, type: Event["type"] = "order.confirmed.v1", time = new Date()): Event => ({
  ...newEvent("/services/order", type, { orderId: randomUUID(), orderVersion: 2, reference: "NX-23456789AB", customerId: customer, total: { amount: "35.00", currency: "USD" } }),
  time: time.toISOString(),
});

it("tells the customer, once, however often the event arrives", async () => {
  const c = await customer();
  const e = about(c.id);
  await Promise.all([store(db, e), store(db, e), store(db, e)]);
  await store(db, e);
  expect(await c.list()).toEqual({
    items: [{ id: e.id, kind: "order_confirmed", orderId: e.data.orderId, orderReference: "NX-23456789AB", at: e.time, read: false }],
    unread: 1, page: { hasMore: false, nextCursor: null },
  });
});

it("shows what happened last on top, in whatever sequence it was heard", async () => {
  const c = await customer();
  const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 12, minute));
  await store(db, about(c.id, "order.delivered.v1", at(3)));
  await store(db, about(c.id, "order.confirmed.v1", at(1)));
  await store(db, about(c.id, "order.shipped.v1", at(2)));
  await store(db, about(c.id, "order.payment_failed.v1", at(0)));
  const first = await c.list("?limit=3");
  expect(first.items.map((n: { kind: string }) => n.kind)).toEqual(["order_delivered", "order_shipped", "order_confirmed"]);
  const rest = await c.list(`?limit=3&cursor=${first.page.nextCursor}`);
  expect(rest).toMatchObject({ items: [{ kind: "order_payment_failed" }], unread: 4, page: { hasMore: false } });
});

it("marks as read what was shown, and nothing else", async () => {
  const [c, other] = [await customer(), await customer()];
  const [a, b, theirs] = [about(c.id), about(c.id), about(other.id)];
  for (const e of [a, b, theirs]) await store(db, e);
  for (let i = 0; i < 2; i++) expect((await c.call("POST", "/v1/notifications/read", { ids: [a.id, theirs.id] })).status).toBe(204);
  const { items, unread } = await c.list();
  expect(unread).toBe(1);
  expect(items.find((n: { id: string }) => n.id === a.id).read).toBe(true);
  await store(db, a); // delivered again: stays read
  expect((await c.list()).unread).toBe(1);
  expect((await other.list()).unread).toBe(1);
});

it("is for the person alone", async () => {
  const [c, other] = [await customer(), await customer()];
  await store(db, about(c.id));
  expect((await other.list()).items).toEqual([]);
  expect((await s.visitor.call("GET", "/v1/notifications")).status).toBe(401);
  people.delete(`Bearer ${c.token}`);
  expect((await c.call("GET", "/v1/notifications")).body).toMatchObject({ status: 403, code: "ACCOUNT_SUSPENDED" });
});

it("refuses requests that aren't well-formed", async () => {
  const { call } = await customer();
  for (const body of [{}, { ids: [] }, { ids: ["x"] }, { ids: Array.from({ length: 101 }, () => randomUUID()) }, { ids: [randomUUID()], all: true }]) {
    expect((await call("POST", "/v1/notifications/read", body)).status, JSON.stringify(body).slice(0, 50)).toBe(422);
  }
  expect((await call("GET", "/v1/notifications?limit=0")).status).toBe(400);
});

it("matches the published contract", async () => {
  expect(await contractOf(s.app)).toEqual(JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8")));
});

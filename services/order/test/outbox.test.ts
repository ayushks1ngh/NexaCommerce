import { randomUUID } from "node:crypto";
import { type Event, isEvent } from "@nexacommerce/service-kit/messaging";
import { testDatabase } from "@nexacommerce/service-kit/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { connect } from "../src/db/client.js";
import { orders, outbox } from "../src/db/schema.js";
import { recordPayment, settlePending, transition } from "../src/orders.js";
import { backlog, deleteOldEvents, sendWaiting } from "../src/outbox.js";

const { db, close } = connect(testDatabase("order").app);
afterAll(close);
beforeEach(() => db.delete(outbox));

async function newOrder() {
  const id = randomUUID();
  const home = { recipientName: "Casey Customer", line1: "1 Main Street", line2: null, city: "Springfield", region: null, postalCode: null, countryCode: "US" };
  const [order] = await db.insert(orders).values({
    id, reference: `NX-${id.slice(0, 10)}`, customerId: randomUUID(), owner: `auth0|${id}`, currency: "USD", subtotal: "30.00", shipping: "5.00", total: "35.00",
    address: home, paymentMethod: "test_approve", requestKey: randomUUID(), requestHash: "x", cartId: randomUUID(), cartVersion: 1,
  }).returning();
  return order!;
}
/** A broker that takes everything, and remembers it. */
const broker = () => {
  const got: Event[] = [];
  return { got, publish: async (events: Event[]) => (got.push(...events), events.map((e) => e.id)) };
};

it("writes down an event with every step of an order", async () => {
  const order = await newOrder();
  await recordPayment(db, order.id, "approved", "request-1");
  await transition(db, order.id, "shipped", "staff", "request-2");
  await transition(db, order.id, "delivered", "staff", "request-3");
  const { got, publish } = broker();
  expect(await sendWaiting(db, publish)).toBe(3);
  expect(got.map((e) => [e.type, e.data.orderVersion, e.requestid])).toEqual([
    ["order.confirmed.v1", 2, "request-1"], ["order.shipped.v1", 3, "request-2"], ["order.delivered.v1", 4, "request-3"],
  ]);
  expect(got.every(isEvent)).toBe(true);
  expect(got[0]).toMatchObject({
    specversion: "1.0", source: "/services/order", subject: order.id,
    data: { orderId: order.id, reference: order.reference, customerId: order.customerId, total: { amount: "35.00", currency: "USD" } },
  });
  expect(JSON.stringify(got)).not.toMatch(/Casey|Main Street|auth0|staff/);
});

it("writes nothing when nothing changed", async () => {
  const { id } = await newOrder();
  await Promise.all([recordPayment(db, id, "declined", null), recordPayment(db, id, "approved", null)]);
  await expect(transition(db, id, "delivered", "staff", null)).rejects.toThrow();
  expect(await db.select().from(outbox)).toHaveLength(1);
});

it("doesn't change the order if the event can't be written down", async () => {
  const { id } = await newOrder();
  // An amount that is no amount: the event would be refused by whoever receives it.
  await db.update(orders).set({ currency: "" }).where(eq(orders.id, id));
  await expect(recordPayment(db, id, "approved", null)).rejects.toThrow();
  expect((await db.select().from(orders).where(eq(orders.id, id)))[0]!.status).toBe("pending_payment");
  expect(await db.select().from(outbox)).toEqual([]);
});

it("an order that can't be changed doesn't hold up the others", async () => {
  const [bad, good] = [await newOrder(), await newOrder()];
  await db.update(orders).set({ currency: "", createdAt: sql`now() - interval '1 day'` }).where(eq(orders.id, bad.id));
  const failed: string[] = [];
  await settlePending(db, { pay: async () => "approved", settle: async () => "approved" }, 0, (id) => failed.push(id));
  expect(failed).toContain(bad.id);
  expect((await db.select().from(orders).where(eq(orders.id, good.id)))[0]!.status).toBe("confirmed");
});

it("sends each event once, also when several copies of the service do it", async () => {
  for (let i = 0; i < 5; i++) await recordPayment(db, (await newOrder()).id, "approved", null);
  const { got, publish } = broker();
  await Promise.all([sendWaiting(db, publish), sendWaiting(db, publish), sendWaiting(db, publish)]);
  await sendWaiting(db, publish);
  expect(got).toHaveLength(5);
  expect(new Set(got.map((e) => e.id)).size).toBe(5);
});

it("keeps what the broker didn't take, and doesn't hold up the rest", async () => {
  for (let i = 0; i < 3; i++) await recordPayment(db, (await newOrder()).id, "approved", null);
  await expect(sendWaiting(db, async () => { throw new Error("away"); })).rejects.toThrow("away");
  expect((await backlog(db)).waiting).toBe(3);
  expect(await sendWaiting(db, async (events) => events.slice(1).map((e) => e.id))).toBe(2);
  const { got, publish } = broker();
  expect(await sendWaiting(db, publish)).toBe(1);
  expect(got).toHaveLength(1);
  expect(await backlog(db)).toEqual({ waiting: 0, oldestSeconds: 0 });
});

it("sends again, as the same event, when it stops between sending and noting it", async () => {
  await recordPayment(db, (await newOrder()).id, "approved", null);
  const { got, publish } = broker();
  // The broker has it, but the answer never arrives.
  await expect(sendWaiting(db, async (events) => { await publish(events); throw new Error("crash"); })).rejects.toThrow();
  await sendWaiting(db, publish);
  expect(got).toHaveLength(2);
  expect(got[0]).toEqual(got[1]);
});

it("knows how long events have been waiting, and forgets old ones that were sent", async () => {
  await recordPayment(db, (await newOrder()).id, "approved", null);
  await db.update(outbox).set({ createdAt: sql`now() - interval '40 days'` });
  expect((await backlog(db)).oldestSeconds).toBeGreaterThan(39 * 86400);
  expect(await deleteOldEvents(db, 30)).toBe(0);
  await sendWaiting(db, broker().publish);
  await db.update(outbox).set({ sentAt: sql`now() - interval '40 days'` });
  expect(await deleteOldEvents(db, 30)).toBe(1);
});

// The way from one service to another, through the real RabbitMQ.
import { randomUUID } from "node:crypto";
import { type BrokerLog, connectBroker, consume, type Event, newEvent, publisher, readDeadLetters } from "@nexacommerce/service-kit/messaging";
import { brokerUrl, emptyQueue, startProxy, until } from "@nexacommerce/service-kit/testing";
import { afterEach, beforeEach, expect, it } from "vitest";

const QUEUE = "notification.orders";
const DEAD = `${QUEUE}.dead`;
const lines: string[] = [];
const write = (details: object, message: string) => void lines.push(`${message} ${JSON.stringify(details)}`);
const log: BrokerLog = { info: write, warn: write, error: write };

const cleanUp: (() => Promise<unknown>)[] = [];
const from = async (user: string, port?: number) => {
  const broker = connectBroker(brokerUrl(user, port), `${user}-test`, log);
  cleanUp.push(() => broker.close());
  await until(() => broker.connected);
  return broker;
};
beforeEach(async () => {
  lines.length = 0;
  for (const queue of [QUEUE, DEAD]) await emptyQueue("notification", queue);
});
afterEach(async () => {
  for (const step of cleanUp.splice(0).reverse()) await step();
});

const event = (changes: object = {}) =>
  newEvent("/services/order", "order.confirmed.v1", {
    orderId: randomUUID(), orderVersion: 2, reference: "NX-23456789AB", customerId: randomUUID(), total: { amount: "35.00", currency: "USD" }, ...changes,
  });
/** Receive with `handle`, and remember what arrived. */
async function receive(handle: (event: Event) => Promise<void> = async () => {}, { ready = async () => {}, port }: { ready?: () => Promise<unknown>; port?: number } = {}) {
  const got: string[] = [];
  const receiver = consume(await from("notification", port), QUEUE, { ready, log, handle: async (e) => (got.push(e.id), handle(e)) });
  cleanUp.push(() => receiver.stop());
  return got;
}
const dead = async () => {
  const found: Awaited<ReturnType<typeof readDeadLetters>> = [];
  await until(async () => (found.push(...(await readDeadLetters(await from("notification"), QUEUE, "list"))), found.length > 0));
  return found;
};

it("delivers events in the sequence they were sent", async () => {
  const got = await receive();
  const events = [event(), event(), event()];
  expect(await publisher(await from("order")).publish(events)).toEqual(events.map((e) => e.id));
  await until(() => got.length === 3);
  expect(got).toEqual(events.map((e) => e.id));
});

it("doesn't call an event sent that no queue takes", async () => {
  const lost = { ...event(), type: "order.nobody_listens.v1" } as unknown as Event;
  const good = event();
  expect(await publisher(await from("order")).publish([lost, good])).toEqual([good.id]);
  expect(lines.join()).toContain("order.nobody_listens.v1");
});

it("says so when the broker is away, and works again when it is back", async () => {
  const proxy = await startProxy(Number(new URL(brokerUrl("order")).port));
  cleanUp.push(proxy.close);
  const [order, got] = [await from("order", proxy.port), await receive(undefined, { port: proxy.port })];
  const { publish } = publisher(order);
  await publish([event()]);
  await until(() => got.length === 1);
  proxy.cut();
  await until(() => !order.connected);
  await expect(publish([event()])).rejects.toThrow();
  proxy.restore();
  await until(() => order.connected);
  const later = event();
  expect(await publish([later])).toEqual([later.id]);
  await until(() => got.includes(later.id));
  expect(lines.join()).not.toContain("local-only");
});

it("tries again when handling fails", async () => {
  let left = 2;
  const got = await receive(async () => {
    if (left-- > 0) throw new Error("not now");
  });
  await publisher(await from("order")).publish([event()]);
  await until(() => got.length === 3);
  expect(new Set(got).size).toBe(1);
});

it("puts an event aside that fails every time, and goes on with the others", async () => {
  const bad = event();
  const got = await receive(async (e) => {
    if (e.id === bad.id) throw new Error("Casey Customer lives at 1 Main Street");
  });
  const good = event();
  await publisher(await from("order")).publish([bad, good]);
  expect(await dead()).toMatchObject([{ id: bad.id, type: "order.confirmed.v1", reason: "delivery_limit" }]);
  expect(got).toContain(good.id);
  expect(got.filter((id) => id === bad.id)).toHaveLength(4);
  expect(lines.join()).not.toContain("Casey");
});

it("puts an event aside at once that isn't what was agreed", async () => {
  const got = await receive();
  const wrong = [event({ total: 35 }), event({ customerId: "somebody" })];
  await publisher(await from("order")).publish(wrong);
  await until(async () => (await readDeadLetters(await from("notification"), QUEUE, "list")).length === 2);
  expect(got).toEqual([]);
});

it("accepts fields it doesn't know, so that the sender can add some", async () => {
  const got = await receive();
  const newer = { ...event({ giftWrapped: true }), somethingnew: "x" };
  await publisher(await from("order")).publish([newer]);
  await until(() => got.length === 1);
});

it("never puts events aside because the database is away", async () => {
  let down = true;
  const away = async () => {
    if (down) throw new Error("down");
  };
  const got = await receive(away, { ready: away });
  const e = event();
  await publisher(await from("order")).publish([e]);
  await until(() => got.length > 8); // more than twice what a bad event gets
  down = false;
  const tried = got.length;
  await until(() => got.length > tried);
  expect(await readDeadLetters(await from("notification"), QUEUE, "list")).toEqual([]);
});

it("sends events that were put aside once more, or drops them", async () => {
  let broken = true;
  const got = await receive(async () => {
    if (broken) throw new Error("a bug");
  });
  const [a, b] = [event(), event()];
  await publisher(await from("order")).publish([a, b]);
  const broker = await from("notification");
  await until(async () => (await readDeadLetters(broker, QUEUE, "list")).length === 2);
  // Looking doesn't take them away.
  expect(await readDeadLetters(broker, QUEUE, "list")).toHaveLength(2);
  expect(await readDeadLetters(broker, QUEUE, "drop", b.id)).toMatchObject([{ id: b.id }]);
  broken = false;
  got.length = 0;
  expect(await readDeadLetters(broker, QUEUE, "retry")).toMatchObject([{ id: a.id }]);
  await until(() => got.length === 1);
  expect(got).toEqual([a.id]);
  expect(await readDeadLetters(broker, QUEUE, "list")).toEqual([]);
});

it("finishes what it is doing before it stops", async () => {
  let finish: (() => void) | undefined;
  const done: string[] = [];
  const receiver = consume(await from("notification"), QUEUE, {
    ready: async () => {}, log,
    handle: async (e) => {
      await new Promise<void>((resolve) => (finish = resolve));
      done.push(e.id);
    },
  });
  const e = event();
  await publisher(await from("order")).publish([e]);
  await until(() => finish !== undefined);
  let over = false;
  const stopped = receiver.stop().then(() => (over = true));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(over).toBe(false);
  finish!();
  await stopped;
  expect(done).toEqual([e.id]);
});

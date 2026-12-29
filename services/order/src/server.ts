import { loadConfig, loadServiceKey, Problem, required, run } from "@nexacommerce/service-kit";
import { connectBroker, publisher } from "@nexacommerce/service-kit/messaging";
import { buildApp } from "./app.js";
import { connect } from "./db/client.js";
import { neighbours } from "./neighbours.js";
import { settlePending, settleStock } from "./orders.js";
import { backlog, deleteOldEvents, sendWaiting } from "./outbox.js";
import { fakePaymentProvider } from "./payments.js";
import { inventoryService } from "./stock.js";

const config = loadConfig(4004);
const [users, products, carts, inventory] = required(process.env, ["USER_SERVICE_URL", "PRODUCT_SERVICE_URL", "CART_SERVICE_URL", "INVENTORY_SERVICE_URL"]).map(
  (url) => new URL(url).origin,
) as [string, string, string, string];
const serviceKey = loadServiceKey();
// Longer than ordering and paying may take, or an order would be settled in the middle.
const settleAfter = Number(process.env.SETTLE_AFTER_SECONDS ?? 30);
if (!(settleAfter >= 1)) throw new Error("SETTLE_AFTER_SECONDS must be a number of seconds, 1 or more");

const { db, close } = connect(config.databaseUrl);
let stopEvents = async () => {};
const stop = () => stopEvents().then(close);
const payments = fakePaymentProvider(db);
const stock = inventoryService(inventory, serviceKey);
const app = await run(config, (options) => buildApp({ ...options, db, payments, stock, neighbours: neighbours({ users, products, carts }) }), stop);

// Several copies of the service may do this at once: each order changes only once.
async function settle() {
  try {
    const payment = await settlePending(db, payments, settleAfter, (order) => app.log.error({ order }, "payment could not be settled"));
    if (payment > 0) app.log.info({ settled: payment }, "open payments settled");
    const held = await settleStock(db, stock, settleAfter, (order) => app.log.error({ order }, "stock could not be settled"));
    if (held > 0) app.log.info({ settled: held }, "held stock settled");
  } catch (error) {
    app.log.error({ reason: error instanceof Problem ? (error.cause ?? error.code) : "database" }, "open orders could not be settled");
  }
}
void settle();
setInterval(settle, settleAfter * 1000).unref();

// Orders don't depend on the broker. While it is away, events wait in the database.
const brokerUrl = process.env.BROKER_URL?.trim();
if (!brokerUrl) {
  app.log.warn("BROKER_URL is not set: events are kept, but not sent");
} else {
  const broker = connectBroker(brokerUrl, "order-service", app.log);
  const { publish } = publisher(broker);
  let last = Promise.resolve();
  const send = async () => {
    try {
      while (broker.connected && (await sendWaiting(db, publish)) === 100);
    } catch (error) {
      app.log.warn({ reason: error instanceof Error ? error.name : "unknown" }, "events could not be sent, will be repeated");
    }
  };
  let sending = false;
  const sender = setInterval(() => {
    if (sending) return;
    sending = true;
    last = send().finally(() => (sending = false));
  }, 500);
  stopEvents = async () => {
    clearInterval(sender);
    await last;
    await broker.close();
  };
}
setInterval(async () => {
  try {
    const { waiting, oldestSeconds } = await backlog(db);
    if (oldestSeconds > 60) app.log.error({ waiting, oldestSeconds }, "events are waiting to be sent");
    await deleteOldEvents(db, 30);
  } catch {
    app.log.error("the outbox could not be checked");
  }
}, 60_000).unref();

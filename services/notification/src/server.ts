import { loadConfig, required, run } from "@nexacommerce/service-kit";
import { connectBroker, consume, countDeadLetters } from "@nexacommerce/service-kit/messaging";
import { sql } from "drizzle-orm";
import { buildApp } from "./app.js";
import { userService } from "./customers.js";
import { connect } from "./db/client.js";
import { store } from "./notifications.js";

const QUEUE = "notification.orders";

const config = loadConfig(4006);
const [users, brokerUrl] = required(process.env, ["USER_SERVICE_URL", "BROKER_URL"]) as [string, string];
const { db, close } = connect(config.databaseUrl);
let stopEvents = async () => {};
const app = await run(
  config,
  (options) => buildApp({ ...options, db, customerId: userService(new URL(users).origin) }),
  () => stopEvents().then(close),
);

const broker = connectBroker(brokerUrl, "notification-service", app.log);
const receiver = consume(broker, QUEUE, { handle: (event) => store(db, event), ready: () => db.execute(sql`select 1`), log: app.log });
stopEvents = async () => {
  await receiver.stop();
  await broker.close();
};

// Somebody has to look at them: README.md, "When something is wrong".
setInterval(async () => {
  if (!broker.connected) return;
  const waiting = await countDeadLetters(broker, QUEUE).catch(() => 0);
  if (waiting > 0) app.log.error({ waiting }, "events were put aside");
}, 60_000).unref();

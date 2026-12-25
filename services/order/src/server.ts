import { loadConfig, required, run } from "@nexacommerce/service-kit";
import { buildApp } from "./app.js";
import { connect } from "./db/client.js";
import { neighbours } from "./neighbours.js";
import { settlePending } from "./orders.js";
import { fakePaymentProvider } from "./payments.js";

const config = loadConfig(4004);
const [users, products, carts] = required(process.env, ["USER_SERVICE_URL", "PRODUCT_SERVICE_URL", "CART_SERVICE_URL"]).map(
  (url) => new URL(url).origin,
) as [string, string, string];
// Longer than any payment may take, or an order would be settled while it is being paid.
const settleAfter = Number(process.env.SETTLE_AFTER_SECONDS ?? 30);
if (!(settleAfter >= 1)) throw new Error("SETTLE_AFTER_SECONDS must be a number of seconds, 1 or more");

const { db, close } = connect(config.databaseUrl);
const payments = fakePaymentProvider(db);
const app = await run(config, (options) => buildApp({ ...options, db, payments, neighbours: neighbours({ users, products, carts }) }), close);

// Several copies of the service may do this at once: each order changes only once.
const settle = () =>
  settlePending(db, payments, settleAfter).then(
    (settled) => settled > 0 && app.log.info({ settled }, "open payments settled"),
    () => app.log.error("open payments could not be settled"),
  );
void settle();
setInterval(settle, settleAfter * 1000).unref();

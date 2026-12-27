import { loadConfig, loadServiceKey, Problem, required, run } from "@nexacommerce/service-kit";
import { buildApp } from "./app.js";
import { connect } from "./db/client.js";
import { neighbours } from "./neighbours.js";
import { settlePending, settleStock } from "./orders.js";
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
const payments = fakePaymentProvider(db);
const stock = inventoryService(inventory, serviceKey);
const app = await run(config, (options) => buildApp({ ...options, db, payments, stock, neighbours: neighbours({ users, products, carts }) }), close);

// Several copies of the service may do this at once: each order changes only once.
async function settle() {
  try {
    const payment = await settlePending(db, payments, settleAfter);
    if (payment > 0) app.log.info({ settled: payment }, "open payments settled");
    const held = await settleStock(db, stock, settleAfter, (order) => app.log.error({ order }, "stock could not be settled"));
    if (held > 0) app.log.info({ settled: held }, "held stock settled");
  } catch (error) {
    app.log.error({ reason: error instanceof Problem ? (error.cause ?? error.code) : "database" }, "open orders could not be settled");
  }
}
void settle();
setInterval(settle, settleAfter * 1000).unref();

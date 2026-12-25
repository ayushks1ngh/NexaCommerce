import { loadConfig, required, run } from "@nexacommerce/service-kit";
import { buildApp } from "./app.js";
import { deleteOldCarts } from "./carts.js";
import { productService } from "./catalog.js";
import { connect } from "./db/client.js";

const config = loadConfig(4003);
const catalog = productService(new URL(required(process.env, ["PRODUCT_SERVICE_URL"])[0]!).origin);
const { db, close } = connect(config.databaseUrl);
const app = await run(config, (options) => buildApp({ ...options, db, catalog }), close);

// Several copies of the service may do this at once; it does no harm.
const cleanUp = () =>
  deleteOldCarts(db).then(
    (deleted) => deleted > 0 && app.log.info({ deleted }, "old carts deleted"),
    () => app.log.error("old carts could not be deleted"),
  );
void cleanUp();
setInterval(cleanUp, 60 * 60 * 1000).unref();

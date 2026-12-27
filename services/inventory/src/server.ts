import { loadConfig, loadServiceKey, run } from "@nexacommerce/service-kit";
import { buildApp } from "./app.js";
import { connect } from "./db/client.js";

const config = loadConfig(4005);
const serviceKey = loadServiceKey();
const { db, close } = connect(config.databaseUrl);
await run(config, (options) => buildApp({ ...options, db, serviceKey }), close);

import { loadConfig, run } from "@nexacommerce/service-kit";
import { buildApp } from "./app.js";
import { connect } from "./db/client.js";

const config = loadConfig(4001);
const { db, close } = connect(config.databaseUrl);
await run(config, (options) => buildApp({ ...options, db }), close);

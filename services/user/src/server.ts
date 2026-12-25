import { buildApp } from "./app.js";
import { auth0Keys } from "./auth.js";
import { loadConfig } from "./config.js";
import { connect } from "./db/client.js";

const config = loadConfig();
const { db, close } = connect(config.databaseUrl);
const app = await buildApp({ ...config, db, keys: auth0Keys(config.issuer), logger: { level: config.logLevel } });
app.addHook("onClose", close);

// Finish the requests in progress, then let go of the database.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(1), 10_000).unref();
    void app.close();
  });
}

await app.listen({ port: config.port, host: config.host });

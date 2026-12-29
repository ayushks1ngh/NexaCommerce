import { run } from "@nexacommerce/service-kit";
import { buildApp } from "./app.js";
import { loadGatewayConfig } from "./config.js";

const { services, limits, ...config } = loadGatewayConfig();
await run(config, (options) => buildApp({ ...options, services, limits }));

// Runs the identity provider of the end-to-end tests in a container.
import { readFileSync } from "node:fs";
import { startIdentityProvider } from "./identity-provider.mjs";

await startIdentityProvider({
  key: readFileSync("/trust/key.pem"), cert: readFileSync("/trust/cert.pem"), host: "tenant.auth.test", port: 443, address: "0.0.0.0",
  clientId: process.env.CLIENT_ID, clientSecret: process.env.CLIENT_SECRET, callback: process.env.CALLBACK,
});
process.once("SIGTERM", () => process.exit(0));

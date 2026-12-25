// Preloaded into the app by the tests only: connections to the test provider's
// name go to its local port. The app itself runs unmodified, with TLS checked.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- --require needs CommonJS
const tls = require("node:tls");

const connect = tls.connect;
tls.connect = function (options, ...rest) {
  if (options?.host === process.env.E2E_PROVIDER_HOST) {
    options = { ...options, host: "127.0.0.1", port: Number(process.env.E2E_PROVIDER_PORT) };
  }
  return connect.call(this, options, ...rest);
};

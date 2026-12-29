// Starts what the end-to-end tests need: the production build, a local identity
// provider, the services asked for, each on its test database, and the gateway.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { request } from "node:https";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brokerUrl, startProxy } from "../../../packages/service-kit/dist/testing.js";
import { startIdentityProvider } from "./identity-provider.mjs";

const PROVIDER = "tenant.auth.test";
const AUDIENCE = "https://api.nexacommerce.example";
const NEXT = ["node_modules/next/dist/bin/next", "start"];

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

/** What the form on this page would send: its hidden fields, and `fields`. */
export function formBody(html, button, fields = {}, nth = 0) {
  const forms = html.split("<form").slice(1).map((f) => f.split("</form>")[0]);
  const form = forms.filter((f) => f.includes(button))[nth];
  assert.ok(form, `no form "${button}"`);
  const body = new FormData();
  for (const [input] of form.matchAll(/<input type="hidden"[^>]*>/g)) {
    const attribute = (name) => new RegExp(` ${name}="([^"]*)"`).exec(input)?.[1] ?? "";
    const plain = attribute("value").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
    body.append(attribute("name"), plain);
  }
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return body;
}

export async function launch({ services = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nexa-e2e-"));
  const [key, cert] = [join(dir, "key.pem"), join(dir, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", `/CN=${PROVIDER}`,
    "-addext", `subjectAltName=DNS:${PROVIDER}`, "-keyout", key, "-out", cert], { stdio: "ignore" });
  const [port, idpPort] = [await freePort(), await freePort()];
  const base = `http://localhost:${port}`;
  const clientSecret = randomBytes(24).toString("hex");
  const idp = await startIdentityProvider({
    key: readFileSync(key), cert: readFileSync(cert), host: PROVIDER, port: idpPort,
    clientId: "nexa-test", clientSecret, callback: `${base}/auth/callback`,
  });
  const ca = readFileSync(cert);
  const trust = {
    NODE_EXTRA_CA_CERTS: cert, NODE_OPTIONS: `--require ${import.meta.dirname}/route-to-provider.cjs`,
    E2E_PROVIDER_HOST: PROVIDER, E2E_PROVIDER_PORT: String(idpPort),
  };

  // The services reach the broker through this, so that a test can cut it off.
  const broker = await startProxy(Number(new URL(brokerUrl("order")).port));

  const output = { log: "" };
  const children = new Set();
  function start(args, env, cwd) {
    const child = spawn(process.execPath, args, {
      cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: "1", ...env },
    });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => (output.log += d));
    children.add(child);
    return child;
  }
  function stop() {
    for (const child of children) child.kill();
    void broker.close();
    idp.server.close();
    idp.server.closeAllConnections();
  }
  async function ready(url) {
    for (let i = 0; i < 100; i++) {
      if (await fetch(url).then((r) => r.ok, () => false)) return;
      await new Promise((r) => setTimeout(r, 200));
    }
    stop(); // or what did start would outlive the tests
    throw new Error(`${url} did not start:\n${output.log}`);
  }

  /** Something that can be stopped and started again. */
  function startable(health, begin) {
    let child;
    return {
      async start() {
        child = begin();
        await ready(health);
      },
      async stop() {
        const ended = new Promise((resolve) => child.once("exit", resolve));
        child.kill();
        await ended;
      },
    };
  }

  /** The real service `name`, on its test database. */
  function service(name, servicePort) {
    const at = (role) => `postgres://${name}_${role}:local-only@127.0.0.1:${process.env.POSTGRES_PORT ?? 55440}/${name}_service_test`;
    const cwd = join(import.meta.dirname, "../../../services", name);
    const url = `http://127.0.0.1:${servicePort}`;
    return {
      url,
      ...startable(`${url}/health/ready`, () => {
        execFileSync(process.execPath, ["dist/db/migrate.js"], { cwd, env: { MIGRATION_DATABASE_URL: at("owner") }, stdio: "pipe" });
        return start(["dist/server.js"], { ...trust, DATABASE_URL: at("app"), AUTH0_DOMAIN: PROVIDER,
          AUTH0_AUDIENCE: AUDIENCE, PORT: String(servicePort),
          ...(["cart", "order"].includes(name) && { PRODUCT_SERVICE_URL: running.product.url }),
          ...(name === "order" && { USER_SERVICE_URL: running.user.url, CART_SERVICE_URL: running.cart.url, INVENTORY_SERVICE_URL: running.inventory.url,
            SETTLE_AFTER_SECONDS: "2" }),
          ...(name === "notification" && { USER_SERVICE_URL: running.user.url }),
          ...(["order", "notification"].includes(name) && { BROKER_URL: brokerUrl(name, broker.port) }),
          ...(["order", "inventory"].includes(name) && { SERVICE_KEY: serviceKey }) }, cwd);
      }),
    };
  }

  const running = {};
  const serviceKey = randomBytes(32).toString("hex");
  for (const name of services) {
    running[name] = service(name, await freePort());
    await running[name].start();
  }
  const gatewayUrl = `http://127.0.0.1:${await freePort()}`;
  const everyService = ["user", "product", "cart", "order", "inventory", "notification"];
  const gateway = startable(`${gatewayUrl}/health/ready`, () => start(["dist/server.js"], {
    ...trust, AUTH0_DOMAIN: PROVIDER, AUTH0_AUDIENCE: AUDIENCE, PORT: new URL(gatewayUrl).port, WEB_SERVER_ADDRESSES: "127.0.0.1",
    // Nobody is at port 1: that service isn't running.
    ...Object.fromEntries(everyService.map((name) => [`${name.toUpperCase()}_SERVICE_URL`, running[name]?.url ?? "http://127.0.0.1:1"])),
  }, join(import.meta.dirname, "../../../services/gateway")));
  if (services.length > 0) await gateway.start();
  start([...NEXT, "-p", String(port)], {
    ...trust, AUTH0_DOMAIN: PROVIDER, AUTH0_CLIENT_ID: "nexa-test", AUTH0_CLIENT_SECRET: clientSecret,
    AUTH0_SECRET: randomBytes(32).toString("hex"), APP_BASE_URL: base,
    ...(services.length > 0 && { AUTH0_AUDIENCE: AUDIENCE, API_URL: gatewayUrl }),
  });
  await ready(base);

  /** A browser: keeps cookies for the app, follows redirects only when asked. */
  function browser() {
    const jar = new Map();
    const visit = async (path, { headers, ...options } = {}) => {
      const res = await fetch(new URL(path, base), {
        redirect: "manual", ...options, headers: { ...headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") },
      });
      for (const line of res.headers.getSetCookie()) {
        const [, name, value] = line.match(/^([^=]+)=([^;]*)/);
        if (value === "" || /max-age=0/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
      return res;
    };
    /** Follow the link to the provider, which signs in and links back. */
    const authorize = (url) =>
      new Promise((resolve, reject) => {
        const { hostname, pathname, search } = new URL(url);
        assert.equal(hostname, PROVIDER);
        request({ host: "127.0.0.1", port: idp.server.address().port, path: pathname + search, servername: PROVIDER,
          ca }, (res) => { res.resume(); resolve(res.headers.location); }).on("error", reject).end();
      });
    const signIn = async (who, returnTo) => {
      const query = new URLSearchParams({ login_hint: who, ...(returnTo && { returnTo }) });
      const toProvider = (await visit(`/auth/login?${query}`)).headers.get("location");
      return visit(await authorize(toProvider));
    };
    const read = async (path) => (await visit(path)).text();
    /** Send the form on `path` whose button says `button`, as a browser without JavaScript does. */
    const submit = async (path, button, fields = {}, nth = 0) => {
      const body = formBody(await read(path), button, fields, nth);
      const res = await visit(path, { method: "POST", body });
      return { status: res.status, location: res.headers.get("location"), html: await res.text() };
    };
    return { jar, visit, authorize, signIn, read, submit };
  }

  return {
    api: `${gatewayUrl}/api/v1`, audience: AUDIENCE, base, broker, browser, clientSecret, gateway, idp, output, services: running,
    /** The same build without any settings. */
    async startBare() {
      const barePort = await freePort();
      start([...NEXT, "-p", String(barePort)], {});
      await ready(`http://localhost:${barePort}`);
      return `http://localhost:${barePort}`;
    },
    stop,
  };
}

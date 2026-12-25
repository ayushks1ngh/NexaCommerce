// Starts what the end-to-end tests need: the production build, a local identity
// provider and, if asked for, the User Service on its test database.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { request } from "node:https";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

export async function launch({ userService = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "nexa-e2e-"));
  const [key, cert] = [join(dir, "key.pem"), join(dir, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", `/CN=${PROVIDER}`,
    "-addext", `subjectAltName=DNS:${PROVIDER}`, "-keyout", key, "-out", cert], { stdio: "ignore" });
  const [port, idpPort, servicePort] = [await freePort(), await freePort(), await freePort()];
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

  const service = {
    url: `http://127.0.0.1:${servicePort}`,
    async start() {
      const at = (user) => `postgres://${user}:local-only@127.0.0.1:${process.env.POSTGRES_PORT ?? 55440}/user_service_test`;
      const cwd = join(import.meta.dirname, "../../../services/user");
      execFileSync(process.execPath, ["dist/db/migrate.js"], { cwd, env: { MIGRATION_DATABASE_URL: at("user_owner") }, stdio: "pipe" });
      service.child = start(["dist/server.js"], { ...trust, DATABASE_URL: at("user_app"), AUTH0_DOMAIN: PROVIDER,
        AUTH0_AUDIENCE: AUDIENCE, PORT: String(servicePort) }, cwd);
      await ready(`${service.url}/health/ready`);
    },
    async stop() {
      const ended = new Promise((resolve) => service.child.once("exit", resolve));
      service.child.kill();
      await ended;
    },
  };

  if (userService) await service.start();
  start([...NEXT, "-p", String(port)], {
    ...trust, AUTH0_DOMAIN: PROVIDER, AUTH0_CLIENT_ID: "nexa-test", AUTH0_CLIENT_SECRET: clientSecret,
    AUTH0_SECRET: randomBytes(32).toString("hex"), APP_BASE_URL: base,
    ...(userService && { AUTH0_AUDIENCE: AUDIENCE, USER_SERVICE_URL: service.url }),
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
    return { jar, visit, authorize, signIn };
  }

  return {
    audience: AUDIENCE, base, browser, clientSecret, idp, output, service,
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

// Signs in to the production build through a local identity provider.
// Run `npm run build` first, then `npm run test:e2e`.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { request } from "node:https";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { startIdentityProvider } from "./identity-provider.mjs";

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

const PROVIDER = "tenant.auth.test";
const app = { log: "" };
const clientSecret = randomBytes(24).toString("hex");
let base, idp, bare;

function startApp(port, env) {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: "1", ...env },
  });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => (app.log += d));
  return child;
}

async function ready(url) {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} did not start:\n${app.log}`);
}

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "nexa-e2e-"));
  const [key, cert] = [join(dir, "key.pem"), join(dir, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", `/CN=${PROVIDER}`,
    "-addext", `subjectAltName=DNS:${PROVIDER}`, "-keyout", key, "-out", cert], { stdio: "ignore" });
  const [port, idpPort, barePort] = [await freePort(), await freePort(), await freePort()];
  base = `http://localhost:${port}`;
  bare = `http://localhost:${barePort}`;
  idp = await startIdentityProvider({
    key: readFileSync(key), cert: readFileSync(cert), host: PROVIDER, port: idpPort,
    clientId: "nexa-test", clientSecret, callback: `${base}/auth/callback`,
  });
  idp.cert = readFileSync(cert);
  app.main = startApp(port, {
    AUTH0_DOMAIN: PROVIDER, AUTH0_CLIENT_ID: "nexa-test", AUTH0_CLIENT_SECRET: clientSecret,
    AUTH0_SECRET: randomBytes(32).toString("hex"), APP_BASE_URL: base, NODE_EXTRA_CA_CERTS: cert,
    NODE_OPTIONS: "--require ./e2e/route-to-provider.cjs", E2E_PROVIDER_HOST: PROVIDER, E2E_PROVIDER_PORT: String(idpPort),
  });
  app.bare = startApp(barePort, {});
  await Promise.all([ready(base), ready(bare)]);
});

after(() => {
  app.main?.kill();
  app.bare?.kill();
  idp?.server.close();
  idp?.server.closeAllConnections();
});

beforeEach(() => {
  idp.control.claims = {};
});

/** A browser: keeps cookies for the app, follows redirects only when asked. */
function browser() {
  const jar = new Map();
  const visit = async (path) => {
    const res = await fetch(new URL(path, base), {
      redirect: "manual", headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") },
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
        ca: idp.cert }, (res) => { res.resume(); resolve(res.headers.location); }).on("error", reject).end();
    });
  const signIn = async (who, returnTo) => {
    const query = new URLSearchParams({ login_hint: who, ...(returnTo && { returnTo }) });
    const toProvider = (await visit(`/auth/login?${query}`)).headers.get("location");
    return visit(await authorize(toProvider));
  };
  return { jar, visit, authorize, signIn };
}

// Next shortens same-site redirects to a path.
const target = (res) => new URL(res.headers.get("location"), base).href;
const page = async (res) => ({ status: res.status, html: await res.text() });

test("a visitor can shop, is offered sign-in, and is sent to it from protected pages", async () => {
  const { visit } = browser();
  const home = await page(await visit("/products"));
  assert.equal(home.status, 200);
  assert.match(home.html, /href="\/auth\/login"/);
  for (const path of ["/account", "/admin"]) {
    const res = await visit(path);
    assert.equal(res.status, 307);
    assert.equal(target(res), `${base}/auth/login?returnTo=${encodeURIComponent(path)}`);
    assert.doesNotMatch(await res.text(), /Your account|Signed in as/);
  }
});

test("a customer signs in, returns to the page they wanted, and is refused the admin page", async () => {
  const b = browser();
  const done = await b.signIn("casey", "/account");
  assert.equal(target(done), `${base}/account`);
  const cookies = done.headers.getSetCookie().filter((c) => c.startsWith("__session"));
  assert.ok(cookies.length > 0);
  for (const c of cookies) {
    assert.match(c, /HttpOnly/i);
    assert.match(c, /SameSite=Lax/i);
  }

  const account = await page(await b.visit("/account"));
  assert.equal(account.status, 200);
  assert.match(account.html, /Casey Customer/);
  assert.match(account.html, /casey@example\.com/);
  assert.doesNotMatch(account.html, /href="\/admin"/);

  const admin = await page(await b.visit("/admin"));
  assert.equal(admin.status, 403);
  assert.match(admin.html, /have access to this page/);
  assert.doesNotMatch(admin.html, /Signed in as/);
});

test("an admin reaches the admin page", async () => {
  const b = browser();
  await b.signIn("avery");
  const admin = await page(await b.visit("/admin"));
  assert.equal(admin.status, 200);
  assert.match(admin.html, /Signed in as[^<]*(<!-- -->)?Avery Admin/);
  assert.match(admin.html, /href="\/admin"/);
});

test("unknown roles grant nothing and names are escaped", async () => {
  const b = browser();
  await b.signIn("mallory");
  assert.equal((await b.visit("/admin")).status, 403);
  const account = await page(await b.visit("/account"));
  assert.doesNotMatch(account.html, /<script>alert\(1\)/);
});

test("tokens never reach the browser or the logs", async () => {
  const b = browser();
  await b.signIn("casey");
  assert.equal((await b.visit("/auth/access-token")).status, 404);
  const seen = [await (await b.visit("/account")).text(), await (await b.visit("/auth/profile")).text(),
    (await b.visit("/auth/logout")).headers.get("location"), app.log].join("\n");
  for (const secret of [...idp.control.issued, clientSecret]) assert.ok(!seen.includes(secret));
  assert.doesNotMatch(seen, /\+15550100/); // a claim the app doesn't use
});

test("signing out ends the session here and at the provider", async () => {
  const b = browser();
  await b.signIn("casey");
  const out = await b.visit("/auth/logout");
  assert.ok(out.headers.get("location").startsWith(`${idp.issuer}oidc/logout?`));
  assert.equal((await b.visit("/account")).status, 307);
});

test("sign-in never returns to another site", async () => {
  for (const evil of ["https://evil.example/", "//evil.example", "/\\evil.example"]) {
    const done = await browser().signIn("casey", evil);
    assert.equal(new URL(target(done)).origin, base);
  }
});

test("a cancelled, forged or replayed sign-in is refused", async () => {
  const failed = async (b, res) => {
    assert.equal(target(res), `${base}/sign-in-error`);
    assert.equal((await b.visit("/account")).status, 307);
  };
  const cancelled = browser();
  await failed(cancelled, await cancelled.signIn("cancel"));

  // Someone else's callback link: this browser never started that sign-in.
  const attacker = browser();
  const start = (await attacker.visit("/auth/login?login_hint=mallory")).headers.get("location");
  const callback = await attacker.authorize(start);
  const victim = browser();
  await failed(victim, await victim.visit(callback));

  for (const claims of [{ nonce: "wrong" }, { aud: "another-app" }, { iss: "https://evil.example/" }, { exp: 1 }]) {
    idp.control.claims = claims;
    const b = browser();
    await failed(b, await b.signIn("casey"));
  }
});

test("a tampered session cookie counts as signed out", async () => {
  const b = browser();
  await b.signIn("avery");
  for (const [k, v] of b.jar) b.jar.set(k, v.slice(0, -6) + "AAAAAA");
  assert.equal((await b.visit("/admin")).status, 307);
});

test("without auth settings the same build still runs, with no sign-in", async () => {
  const home = await page(await fetch(`${bare}/products`));
  assert.equal(home.status, 200);
  assert.doesNotMatch(home.html, /\/auth\/login/);
  const account = await page(await fetch(`${bare}/account`));
  assert.match(account.html, /Sign-in isn/);
});

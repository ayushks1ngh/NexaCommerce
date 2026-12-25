// Signs in to the production build through a local identity provider.
// Run `npm run build` first, then `npm run test:e2e`.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { launch } from "./harness.mjs";

let app, base, bare, browser, idp;
before(async () => {
  app = await launch();
  ({ base, browser, idp } = app);
  bare = await app.startBare();
});
after(() => app?.stop());
beforeEach(() => {
  idp.control.claims = {};
});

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
    (await b.visit("/auth/logout")).headers.get("location"), app.output.log].join("\n");
  for (const secret of [...idp.control.issued, app.clientSecret]) assert.ok(!seen.includes(secret));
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

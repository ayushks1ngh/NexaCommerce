// The account pages against the real User Service and PostgreSQL. Forms are sent
// the way a browser without JavaScript does it, so that path is covered too.
// Needs a build of both, and the database from infrastructure/local.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { launch } from "./harness.mjs";
import { people } from "./identity-provider.mjs";

let app, browser, idp;
before(async () => {
  app = await launch({ userService: true });
  ({ browser, idp } = app);
});
after(() => app?.stop());
beforeEach(() => {
  idp.control.accessTokenSeconds = 3600;
});

/** Somebody new, signed in. */
async function newCustomer() {
  const who = randomUUID();
  people[who] = { sub: `auth0|${who}`, name: "Riley New", email: `${who}@example.com`, email_verified: true };
  const b = browser();
  await b.signIn(who);
  const read = async (path) => (await b.visit(path)).text();
  /** Fill in and send the form on `path` whose button says `button`. */
  const submit = async (path, button, fields = {}, nth = 0) => {
    const forms = (await read(path)).split("<form").slice(1).map((f) => f.split("</form>")[0]);
    const form = forms.filter((f) => f.includes(button))[nth];
    assert.ok(form, `no form "${button}" on ${path}`);
    const body = new FormData();
    for (const [input] of form.matchAll(/<input type="hidden"[^>]*>/g)) {
      const attribute = (name) => new RegExp(` ${name}="([^"]*)"`).exec(input)?.[1] ?? "";
      const plain = attribute("value").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&");
      body.append(attribute("name"), plain);
    }
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    const res = await b.visit(path, { method: "POST", body });
    return { status: res.status, location: res.headers.get("location"), html: await res.text() };
  };
  return { ...b, who, read, submit };
}

const address = {
  recipientName: "Riley New", line1: "1 Main Street", line2: "", city: "Springfield", region: "IL",
  postalCode: "62701", countryCode: "US",
};
const NEW = "/account/addresses/new";
const saved = (html) => [...new Set([...html.matchAll(/\/account\/addresses\/([0-9a-f-]{36})/g)].map((m) => m[1]))];

test("a customer saves a name and manages addresses", async () => {
  const c = await newCustomer();
  assert.match(await c.read("/account"), /Nothing saved yet/);

  assert.match((await c.submit("/account", "Save name", { displayName: " Ri " })).html, /Saved/);
  assert.match(await c.read("/account"), /name="displayName"[^>]*value="Ri"|value="Ri"[^>]*name="displayName"/);

  const added = await c.submit(NEW, "Save address", address);
  assert.equal(added.status, 303);
  assert.match(added.location, /\/account$/);
  await c.submit(NEW, "Save address", { ...address, line1: "2 Side Street", countryCode: "DE" });
  let html = await c.read("/account");
  assert.ok(html.indexOf("1 Main Street") < html.indexOf("2 Side Street")); // the default comes first
  assert.match(html, /Germany/);

  await c.submit("/account", "Make default");
  html = await c.read("/account");
  assert.ok(html.indexOf("2 Side Street") < html.indexOf("1 Main Street"));

  const edit = `/account/addresses/${saved(html)[0]}`;
  assert.match(await c.read(edit), /This is your default address/);
  await c.submit(edit, "Save address", { ...address, line1: "3 New Road" });
  html = await c.read("/account");
  assert.match(html, /3 New Road/);
  assert.doesNotMatch(html, /2 Side Street/);

  assert.match((await c.submit(edit, "Delete address")).location, /\/account$/);
  html = await c.read("/account");
  assert.equal(saved(html).length, 1);
  assert.equal((await c.read(edit)).includes("3 New Road"), false);
});

test("a mistake is shown by its field, and nothing typed is lost", async () => {
  const c = await newCustomer();
  const { status, html } = await c.submit(NEW, "Save address", { ...address, line1: "  ", city: "Kept City", countryCode: "FR" });
  assert.equal(status, 200);
  assert.match(html, /role="alert"[^>]*>Please check the marked fields/);
  assert.match(html, /id="line1-error"/);
  assert.match(html, /value="Kept City"/);
  assert.match(html, /<option value="FR" selected=""/);
  assert.doesNotMatch(html, /id="city-error"/);
  assert.match(await c.read("/account"), /Nothing saved yet/);
});

test("nobody can see or change another person's address", async () => {
  const [owner, other] = [await newCustomer(), await newCustomer()];
  await owner.submit(NEW, "Save address", address);
  await other.submit(NEW, "Save address", { ...address, line1: "9 Other Road" });
  const [mine] = saved(await owner.read("/account"));
  const [theirs] = saved(await other.read("/account"));
  assert.doesNotMatch(await other.read(`/account/addresses/${mine}`), /Main Street/);

  // The other person's own form, changed to name the first person's address.
  const visit = other.visit;
  const forged = { ...address, line1: "HACKED" };
  const page = await other.read(`/account/addresses/${theirs}`);
  assert.ok(page.includes(theirs));
  const body = new FormData();
  const form = page.split("<form").slice(1).map((f) => f.split("</form>")[0]).find((f) => f.includes("Save address"));
  for (const [input] of form.matchAll(/<input type="hidden"[^>]*>/g)) {
    const at = (name) => (new RegExp(` ${name}="([^"]*)"`).exec(input)?.[1] ?? "").replaceAll("&quot;", '"').replaceAll(theirs, mine);
    body.append(at("name"), at("value"));
  }
  assert.ok([...body.values()].some((v) => v.includes(mine)));
  for (const [k, v] of Object.entries(forged)) body.append(k, v);
  await visit(`/account/addresses/${theirs}`, { method: "POST", body });
  assert.doesNotMatch(await owner.read("/account"), /HACKED/);
});

test("a visitor's form post changes nothing and leads to sign-in", async () => {
  const c = await newCustomer();
  c.jar.set("later", "x");
  const jar = new Map(c.jar);
  const page = await c.read(NEW);
  c.jar.clear();
  const body = new FormData();
  for (const [input] of page.matchAll(/<input type="hidden"[^>]*>/g)) {
    const at = (name) => (new RegExp(` ${name}="([^"]*)"`).exec(input)?.[1] ?? "").replaceAll("&quot;", '"');
    body.append(at("name"), at("value"));
  }
  for (const [k, v] of Object.entries(address)) body.append(k, v);
  const res = await c.visit(NEW, { method: "POST", body });
  assert.equal(res.status, 303);
  assert.match(res.headers.get("location"), /^\/auth\/login|\/auth\/login\?/);
  for (const [k, v] of jar) c.jar.set(k, v);
  assert.match(await c.read("/account"), /Nothing saved yet/);
  // Skipping the proxy's check with a POST shows nothing of a protected page.
  const stranger = browser();
  assert.doesNotMatch(await (await stranger.visit("/admin", { method: "POST", body: "x" })).text(), /Signed in as/);
});

test("an expiring access token is renewed exactly once per visit and stays in use", async () => {
  idp.control.accessTokenSeconds = 1; // below the 30 seconds in which it is renewed early
  const c = await newCustomer();
  const before = idp.control.renewed;
  for (let i = 1; i <= 3; i++) {
    // Each refresh token works once. If a page renewed on its own, or the new
    // token wasn't stored, the next visit would end at sign-in.
    if (i === 3) idp.control.accessTokenSeconds = 3600;
    const res = await c.visit("/account");
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Nothing saved yet/);
    assert.equal(idp.control.renewed - before, i);
  }
  const settled = idp.control.renewed;
  await c.read("/account");
  assert.equal(idp.control.renewed, settled);
});

test("a form sent with an expired access token is saved, and the session goes on", async () => {
  idp.control.accessTokenSeconds = 1;
  const c = await newCustomer();
  // Stays on the page, which reads from the service again in the same request.
  assert.match((await c.submit("/account", "Save name", { displayName: "Ri" })).html, /Saved/);
  assert.equal((await c.submit(NEW, "Save address", address)).status, 303);
  assert.match(await c.read("/account"), /Main Street/);
});

test("a session whose refresh token was revoked goes back to sign-in", async () => {
  idp.control.accessTokenSeconds = 1;
  const c = await newCustomer();
  idp.renewals.clear();
  const res = await c.visit("/account");
  assert.equal(res.status, 307);
  assert.match(res.headers.get("location"), /\/auth\/login\?returnTo=%2Faccount/);
});

test("a suspended customer is told so, and can't change anything", async () => {
  const c = await newCustomer();
  await c.submit(NEW, "Save address", address);
  const form = await c.read(NEW);
  assert.match(form, /Save address/);
  const staff = { headers: { authorization: `Bearer ${idp.apiToken(app.audience, "auth0|staff", { permissions: ["users:read", "users:write"] })}`, "content-type": "application/json" } };
  const found = await fetch(`${app.service.url}/v1/admin/users?q=${c.who}`, staff).then((r) => r.json());
  assert.equal(found.items.length, 1);
  const suspended = await fetch(`${app.service.url}/v1/admin/users/${found.items[0].id}/status`, {
    ...staff, method: "PATCH", body: JSON.stringify({ status: "suspended", reason: "test" }),
  });
  assert.equal(suspended.status, 200);
  const html = await c.read("/account");
  assert.match(html, /This account is suspended/);
  assert.doesNotMatch(html, /Main Street/);
  assert.match((await c.submit(NEW, "Save address", address)).location, /\/account$/);
});

test("tokens stay out of pages and logs", async () => {
  const c = await newCustomer();
  await c.submit(NEW, "Save address", address);
  const seen = [await c.read("/account"), await c.read(NEW), app.output.log].join("\n");
  for (const token of idp.control.issued) assert.ok(!seen.includes(token));
  assert.doesNotMatch(app.output.log, /Main Street|Riley/);
});

test("without the User Service the account page still works, and says what is missing", async () => {
  const c = await newCustomer();
  await c.submit(NEW, "Save address", address);
  await app.service.stop();
  const html = await c.read("/account");
  assert.match(html, /Riley New/);
  assert.match(html, /be shown right now/);
  const { html: form } = await c.submit(NEW, "Save address", { ...address, city: "Kept City" });
  assert.match(form, /save this right now/);
  assert.match(form, /value="Kept City"/);
  await app.service.start();
  assert.match(await c.read("/account"), /Main Street/);
});

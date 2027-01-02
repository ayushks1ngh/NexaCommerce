// The cart against the real Cart and Product Service.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { formBody } from "./browser.mjs";
import { launch } from "./harness.mjs";
import { people } from "./identity-provider.mjs";

let app;
/** Changes the catalog directly; the admin pages have their own tests. */
let manage, categoryId;
before(async () => {
  app = await launch({ services: ["product", "cart"] });
  const token = app.idp.apiToken(app.audience, "auth0|staff", { permissions: ["products:write", "products:publish"] });
  manage = async (method, path, body) => {
    const res = await fetch(`${app.api}/admin${path}`, {
      method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    assert.ok(res.ok, `${method} ${path}: ${res.status}`);
    return res.json();
  };
  const tag = randomUUID().slice(0, 8);
  categoryId = (await manage("POST", "/categories", { name: `Cart ${tag}`, slug: `cart-${tag}` })).id;
});
after(() => app?.stop());

async function sell(amount = "10.00") {
  const tag = randomUUID().slice(0, 8);
  const p = await manage("POST", "/products", { sku: tag, slug: `thing-${tag}`, name: `Thing ${tag}`, price: { amount, currency: "USD" }, categoryId });
  await manage("POST", `/products/${p.id}/publication`, { published: true });
  return { ...p, path: `/products/${p.slug}` };
}
async function newCustomer() {
  const who = randomUUID();
  people[who] = { sub: `auth0|${who}`, name: "Riley New", email: `${who}@example.com`, email_verified: true };
  const b = app.browser();
  await b.signIn(who);
  return { ...b, who, add: (p, quantity) => b.submit(p.path, "Add to cart", { quantity }) };
}
const text = (html) => html.replaceAll("<!-- -->", "").replace(/<script[\s\S]*?<\/script>/g, "").replaceAll("&#x27;", "'");
const total = (html) => /Estimated total<\/span><span>([^<]*)/.exec(html)?.[1];
/** The quantity field of a product in the cart. */
const quantity = (html, p) => new RegExp(`Quantity<span[^>]*> of ${p.name}</span><input[^>]*value="(\\d+)"`).exec(text(html))?.[1];

test("a customer fills a cart, changes it and empties it", async () => {
  const c = await newCustomer();
  const [a, b] = [await sell("0.10"), await sell("20.00")];
  assert.match(await c.read("/cart"), /Your cart is empty/);

  assert.match(text((await c.add(a, "2")).html), /Added 2 to your cart/);
  await c.add(a, "1"); // adds to what is there
  await c.add(b, "1");
  let html = await c.read("/cart");
  assert.equal(quantity(html, a), "3");
  assert.equal(total(html), "$20.30");

  await c.submit("/cart", `Update<span class="sr-only">: <!-- -->${b.name}`, { quantity: "4" });
  assert.equal(total(await c.read("/cart")), "$80.30");

  await c.submit("/cart", `Remove<span class="sr-only">: <!-- -->${b.name}`);
  html = await c.read("/cart");
  assert.equal(total(html), "$0.30");
  assert.ok(!text(html).includes(b.name));
  assert.match(await c.read("/products"), /href="\/cart"/);

  // It is there again after signing out and in, unlike a cart kept in the browser.
  c.jar.clear();
  assert.equal((await c.visit("/cart")).status, 307);
  await c.signIn(c.who);
  assert.equal(total(await c.read("/cart")), "$0.30");
});

test("a visitor is sent to sign in, and back to the product", async () => {
  const p = await sell();
  const visitor = app.browser();
  const html = await visitor.read(p.path);
  assert.ok(html.includes(`/auth/login?returnTo=${encodeURIComponent(p.path)}`));
  assert.doesNotMatch(html, /Add to cart/);
  assert.match((await visitor.visit("/cart")).headers.get("location"), /returnTo=%2Fcart/);
  // A customer's form, sent without the customer.
  const c = await newCustomer();
  const body = formBody(await c.read(p.path), "Add to cart", { quantity: "1" });
  assert.match((await visitor.visit(p.path, { method: "POST", body })).headers.get("location"), /\/auth\/login/);
  assert.match(await c.read("/cart"), /Your cart is empty/);
});

test("quantities have limits, and the message says which", async () => {
  const c = await newCustomer();
  const p = await sell();
  for (const bad of ["0", "21", "x", ""]) assert.match(text((await c.add(p, bad)).html), /Enter a number from 1 to 20/);
  await c.add(p, "15");
  assert.match(text((await c.add(p, "6")).html), /at most 20\. Your cart already has 15/);
  assert.equal(quantity(await c.read("/cart"), p), "15");
});

test("adding works after the access token has expired while browsing", async () => {
  const p = await sell();
  app.idp.control.accessTokenSeconds = 1;
  const c = await newCustomer();
  app.idp.control.accessTokenSeconds = 3600;
  // Longer than the clock difference the services accept.
  await new Promise((resolve) => setTimeout(resolve, 7000));
  assert.match(text((await c.add(p, "1")).html), /Added to your cart/);
  assert.equal(quantity(await c.read("/cart"), p), "1");
});

test("adding from several pages at once loses nothing", async () => {
  const c = await newCustomer();
  const p = await sell();
  const results = await Promise.all([c.add(p, "1"), c.add(p, "2"), c.add(p, "3")]);
  for (const { html } of results) assert.match(text(html), /Added( \d)? to your cart/);
  assert.equal(quantity(await c.read("/cart"), p), "6");
});

test("a new price and a withdrawn product are pointed out", async () => {
  const c = await newCustomer();
  const [a, b] = [await sell("10.00"), await sell("5.00")];
  await c.add(a, "1");
  await c.add(b, "1");
  await manage("PATCH", `/products/${a.id}`, { price: { amount: "12.00", currency: "USD" } });
  const stale = await c.read(b.path);
  await manage("POST", `/products/${b.id}/publication`, { published: false });
  const html = text(await c.read("/cart"));
  assert.match(html, /The price has changed\. It was \$10\.00/);
  assert.match(html, /One product is no longer for sale/);
  assert.equal(total(html), "$12.00");
  // The product page was still open.
  const res = await c.visit(b.path, { method: "POST", body: formBody(stale, "Add to cart", { quantity: "1" }) });
  assert.match(text(await res.text()), /no longer for sale/);
});

test("the cart survives without the Product Service, and the shop without the Cart Service", async () => {
  const c = await newCustomer();
  const p = await sell("3.00");
  await c.add(p, "2");
  await app.services.product.stop();
  const html = text(await c.read("/cart"));
  assert.match(html, /Current prices can't be loaded/);
  assert.equal(total(html), "$6.00");
  await app.services.product.start();

  await app.services.cart.stop();
  assert.match(text(await c.read("/cart")), /can't be shown right now/);
  assert.match(text((await c.add(p, "1")).html), /couldn't change your cart right now/);
  await app.services.cart.start();
  assert.equal(quantity(await c.read("/cart"), p), "2");
});

test("tokens and customers stay out of the logs", async () => {
  for (const token of app.idp.control.issued) assert.ok(!app.output.log.includes(token));
  assert.doesNotMatch(app.output.log, /Riley|@example\.com/);
});

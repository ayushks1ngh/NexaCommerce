// From the cart to a delivered order, with all six real services and the gateway.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { until } from "../../../packages/service-kit/dist/testing.js";
import { formBody } from "./browser.mjs";
import { launch } from "./harness.mjs";
import { people } from "./identity-provider.mjs";

let app, manage, restock, categoryId;
before(async () => {
  app = await launch({ services: ["user", "product", "cart", "inventory", "order", "notification"] });
  const token = app.idp.apiToken(app.audience, "auth0|staff", { permissions: ["products:write", "products:publish"] });
  manage = async (method, path, body) => {
    const res = await fetch(`${app.api}/admin${path}`, {
      method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    assert.ok(res.ok, `${method} ${path}: ${res.status}`);
    return res.json();
  };
  const stockToken = app.idp.apiToken(app.audience, "auth0|stock", { permissions: ["inventory:write"] });
  restock = async (id, change) => {
    const res = await fetch(`${app.api}/admin/stock/${id}/adjustments`, {
      method: "POST", headers: { authorization: `Bearer ${stockToken}`, "content-type": "application/json", "idempotency-key": randomUUID() },
      body: JSON.stringify({ change, reason: "counted" }),
    });
    assert.ok(res.ok, `stock: ${res.status}`);
    return (await res.json()).available;
  };
  const tag = randomUUID().slice(0, 8);
  categoryId = (await manage("POST", "/categories", { name: `Order ${tag}`, slug: `order-${tag}` })).id;
});
after(() => app?.stop());

async function sell(amount, stock = 50) {
  const tag = randomUUID().slice(0, 8);
  const p = await manage("POST", "/products", { sku: tag, slug: `item-${tag}`, name: `Item ${tag}`, price: { amount, currency: "USD" }, categoryId });
  await manage("POST", `/products/${p.id}/publication`, { published: true });
  if (stock > 0) await restock(p.id, stock);
  return { ...p, path: `/products/${p.slug}` };
}
async function signedIn(claims = {}) {
  const who = randomUUID();
  people[who] = { sub: `auth0|${who}`, name: "Riley New", email: `${who}@example.com`, email_verified: true, ...claims };
  const b = app.browser();
  await b.signIn(who);
  return b;
}
const address = { recipientName: "Riley New", line1: "1 Main Street", line2: "", city: "Springfield", region: "IL", postalCode: "62701", countryCode: "US" };
const NEW_ADDRESS = "/account/addresses/new?for=checkout";
const text = (html) => html.replaceAll("<!-- -->", "").replace(/<script[\s\S]*?<\/script>/g, "").replaceAll("&#x27;", "'");
const ORDER = "with Razorpay";

/** Somebody with an address and 2 × 10.00 in the cart. */
async function shopper(product) {
  const c = await signedIn();
  product ??= await sell("10.00");
  await c.submit(NEW_ADDRESS, "Save address", address);
  await c.submit(product.path, "Add to cart", { quantity: "2" });
  /** The form as it is now, to be sent later. */
  const form = async (paymentMethod = "test_approve") => {
    const html = await c.read("/checkout");
    const addressId = /name="addressId"[^>]*value="([^"]+)"/.exec(html)?.[1];
    return formBody(html, ORDER, { addressId, paymentMethod });
  };
  const send = async (body) => {
    const res = await c.visit("/checkout", { method: "POST", body });
    return { status: res.status, location: res.headers.get("location"), html: text(await res.text()) };
  };
  const orders = async () => new Set([...(await c.read("/orders")).matchAll(/href="\/orders\/([0-9a-f-]{36})"/g)].map((m) => m[1]));
  return { ...c, product, form, send, orders, buy: async (method) => send(await form(method)) };
}

test("a customer orders what is in the cart, and staff deliver it", async () => {
  const c = await signedIn();
  const [a, b] = [await sell("10.00"), await sell("15.50")];
  assert.match(text(await c.read("/checkout")), /Your cart is empty/);
  await c.submit(a.path, "Add to cart", { quantity: "2" });
  await c.submit(b.path, "Add to cart", { quantity: "1" });
  assert.match(await c.read("/cart"), /href="\/checkout"/);

  assert.match(text(await c.read("/checkout")), /You need an address to order/);
  const saved = await c.submit(NEW_ADDRESS, "Save address", address);
  assert.match(saved.location, /\/checkout$/);

  const page = await c.read("/checkout");
  assert.match(text(page), /Pay \$40\.50 with Razorpay/); // 35.50 and shipping
  const addressId = /name="addressId"[^>]*value="([^"]+)"/.exec(page)[1];
  const { status, location } = await c.submit("/checkout", ORDER, { addressId, paymentMethod: "test_approve" });
  assert.equal(status, 303);
  const path = new URL(location, app.base).pathname;
  const html = text(await c.read(path));
  assert.match(html, /Thank you\. Your order is confirmed/);
  for (const expected of [a.name, b.name, "1 Main Street", "$40.50"]) assert.ok(html.includes(expected), expected);
  assert.match(await c.read("/cart"), /Your cart is empty/);
  const reference = /NX-[0-9A-Z]{10}/.exec(html)[0];
  assert.ok((await c.read("/orders")).includes(reference));

  // The price goes up. This order stays as it was.
  await manage("PATCH", `/products/${a.id}`, { price: { amount: "99.00", currency: "USD" } });
  assert.match(text(await c.read(path)), /\$40\.50/);

  const role = { "https://nexacommerce.example/roles": ["admin"] };
  const staff = await signedIn({ ...role, permissions: ["orders:read", "orders:write"] });
  const found = await staff.read(`/admin/orders?reference=${reference.toLowerCase()}`);
  const admin = /\/admin\/orders\/[0-9a-f-]{36}/.exec(found)[0];
  for (const step of ["shipped", "delivered"]) {
    const { html } = await staff.submit(admin, `Mark as ${step}`);
    assert.doesNotMatch(text(html), /couldn't save|isn't possible/);
  }
  assert.doesNotMatch(await staff.read(admin), /Mark as/);
  assert.match(text(await c.read(path)), /Your order was delivered/);

  const reader = await signedIn({ ...role, permissions: ["orders:read"] });
  assert.match(await reader.read(admin), new RegExp(reference));
  const nobody = await signedIn({ ...role, permissions: [] });
  assert.match(text(await nobody.read("/admin/orders")), /not the permission to manage orders/);
  assert.equal((await c.visit(admin)).status, 403);
});

test("pressing the button twice orders once", async () => {
  const c = await shopper();
  const form = await c.form();
  const results = await Promise.all([c.send(form), c.send(form), c.send(form)]);
  assert.equal(new Set(results.map((r) => r.location)).size, 1);
  assert.match(results[0].location, /\/orders\//);
  assert.equal((await c.orders()).size, 1);
});

test("two open checkout pages can't both sell the cart", async () => {
  const c = await shopper();
  const [one, two] = [await c.form(), await c.form()];
  assert.equal((await c.send(one)).status, 303);
  const second = await c.send(two);
  assert.notEqual(second.status, 303);
  assert.equal((await c.orders()).size, 1);
});

test("a price that changed meanwhile is shown before anything is ordered", async () => {
  const c = await shopper();
  const form = await c.form();
  await manage("PATCH", `/products/${c.product.id}`, { price: { amount: "12.00", currency: "USD" } });
  const { html } = await c.send(form);
  assert.match(html, /Your cart or a price changed/);
  assert.match(html, /Pay \$29\.00 with Razorpay/);
  assert.equal((await c.orders()).size, 0);
  assert.equal((await c.buy()).status, 303);

  // And one that was withdrawn stops the checkout.
  const d = await shopper();
  await manage("POST", `/products/${d.product.id}/publication`, { published: false });
  assert.match(text(await d.read("/checkout")), /no longer for sale/);
  assert.doesNotMatch(await d.read("/cart"), /href="\/checkout"/);
});

test("a declined payment keeps the cart, and can be tried again", async () => {
  const c = await shopper();
  const { location } = await c.buy("test_decline");
  assert.match(text(await c.read(location)), /payment was declined, so nothing was ordered/);
  assert.match(await c.read("/cart"), /href="\/checkout"/);
  const again = await c.buy();
  assert.notEqual(again.location, location);
  assert.match(text(await c.read(again.location)), /Your order is confirmed/);
});

test("a payment without an answer is settled later, not guessed", async () => {
  const c = await shopper();
  const { location } = await c.buy("test_timeout");
  assert.match(text(await c.read(location)), /don't know yet whether the payment went through/);
  assert.match(await c.read("/cart"), /Your cart is empty/);
  for (let i = 0; ; i++) {
    if (/Your order is confirmed/.test(await c.read(location))) break;
    assert.ok(i < 40, "never settled");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
});

const ADMIN = { "https://nexacommerce.example/roles": ["admin"] };
const CATALOG = ["products:write", "products:publish"];

test("staff keep the stock, and the shop shows it", async () => {
  const p = await sell("10.00", 0);
  const edit = `/admin/products/${p.id}`;
  const staff = await signedIn({ ...ADMIN, permissions: [...CATALOG, "inventory:read", "inventory:write"] });
  const c = await signedIn();
  const change = async (change, note = "") => text((await staff.submit(edit, "Change stock", { change, reason: "received", note })).html);
  assert.match(text(await c.read(p.path)), /Sold out/);
  assert.doesNotMatch(await c.read(p.path), /Add to cart/);

  for (const bad of ["0", "x", "1.5", "9999999"]) assert.match(await change(bad), /Enter a whole number/);
  assert.match(await change("+3", "Delivery 7"), /Stock changed/);
  assert.match(await change("-4"), /more than is available/);
  assert.match(text(await staff.read(edit)), /Received: Delivery 7/);
  assert.match(text(await c.read(p.path)), /Only 3 left/);
  assert.match(await c.read(p.path), /Add to cart/);
  await change("20");
  assert.match(text(await c.read(p.path)), /In stock/);
  assert.match(text(await staff.read(`/admin/products?q=${p.sku}`)), /Available[\s\S]*>23</);

  const reader = await signedIn({ ...ADMIN, permissions: [...CATALOG, "inventory:read"] });
  assert.match(text((await reader.submit(edit, "Change stock", { change: "1", reason: "lost", note: "" })).html), /doesn't have the permission/);
  const none = await signedIn({ ...ADMIN, permissions: CATALOG });
  assert.match(text(await none.read(edit)), /not the permission to see the stock/);
  assert.equal(await restock(p.id, 1), 24);
});

test("the last ones are sold once, however many want them", async () => {
  const p = await sell("10.00", 5);
  const people = await Promise.all([1, 2, 3, 4].map(() => shopper(p))); // two each
  const forms = await Promise.all(people.map((c) => c.form()));
  const results = await Promise.all(people.map((c, i) => c.send(forms[i])));
  assert.equal(results.filter((r) => r.status === 303).length, 2);
  for (const { html } of results.filter((r) => r.status !== 303)) assert.match(html, /There isn't enough of everything: .* \(1 left\)/);
  assert.equal(await restock(p.id, 1), 2);
});

test("a declined payment gives the stock back", async () => {
  const c = await shopper(await sell("10.00", 2));
  await c.buy("test_decline");
  assert.match(text(await c.read(c.product.path)), /Only 2 left/);
  await c.buy();
  assert.match(text(await c.read(c.product.path)), /Sold out/);
});

test("without the Inventory Service the shop goes on, but nothing is ordered", async () => {
  const c = await shopper();
  const form = await c.form();
  await app.services.inventory.stop();
  assert.match(await c.read(c.product.path), /Add to cart/);
  assert.doesNotMatch(text(await c.read(c.product.path)), /Sold out|In stock/);
  assert.match(text(await c.read("/checkout")), /Ordering isn't possible right now/);
  await c.send(form);
  await app.services.inventory.start();
  assert.equal((await c.orders()).size, 0);
  assert.equal((await c.send(form)).status, 303);
  assert.equal(await restock(c.product.id, 1), 49);
});

test("nobody sees another person's order", async () => {
  const [c, other] = [await shopper(), await signedIn()];
  const { location } = await c.buy();
  const path = new URL(location, app.base).pathname;
  const html = text(await other.read(path));
  assert.doesNotMatch(html, /Main Street|NX-/);
  assert.match(html, /noindex/); // the "not found" page
  assert.match(text(await other.read("/orders")), /nothing here yet/);
  for (const protectedPath of [path, "/orders", "/checkout"]) {
    assert.match((await app.browser().visit(protectedPath)).headers.get("location"), /\/auth\/login/);
  }
  // A forged choice of somebody else's address.
  const d = await shopper();
  const form = await d.form();
  const mine = form.get("addressId");
  form.set("addressId", (await c.read("/account")).match(/addresses\/([0-9a-f-]{36})/)[1]);
  assert.notEqual(form.get("addressId"), mine);
  assert.match((await d.send(form)).html, /Please choose an address/);
  assert.equal((await d.orders()).size, 0);
});

test("an outage is reported, and trying again after it orders once", async () => {
  const c = await shopper();
  const form = await c.form();
  await app.services.order.stop();
  const failed = await c.visit("/checkout", { method: "POST", body: form });
  const html = await failed.text();
  assert.match(text(await c.read("/orders")), /can't be shown right now/);
  assert.match(text(html), /Ordering isn't possible right now|couldn't confirm your order/);
  await app.services.order.start();
  assert.equal((await c.send(form)).status, 303);
  assert.equal((await c.send(form)).status, 303);
  assert.equal((await c.orders()).size, 1);
});

/** Look until it is there. Messages come by themselves, a moment later. */
async function eventually(c, path, expected) {
  for (let i = 0; ; i++) {
    const html = text(await c.read(path));
    if (expected.test(html)) return html;
    assert.ok(i < 60, `${path} never showed ${expected}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
const MESSAGES = "/account/messages";

test("customers are told what happens to their orders", async () => {
  const [c, other] = [await shopper(), await shopper()];
  assert.match(text(await c.read(MESSAGES)), /nothing here yet/);
  await c.buy("test_decline");
  await eventually(c, MESSAGES, /payment was declined/);
  const { location } = await c.buy();
  const html = await eventually(c, MESSAGES, /is confirmed/);
  assert.ok(html.includes(new URL(location, app.base).pathname));
  assert.ok(html.indexOf("is confirmed") < html.indexOf("was declined"), "the latest first");
  assert.match(text(await c.read("/account")), /\(2 new\)/);
  assert.match(text(await other.read(MESSAGES)), /nothing here yet/);

  await c.submit(MESSAGES, "Mark as read");
  assert.doesNotMatch(await c.read(MESSAGES), /Mark as read/);
  assert.doesNotMatch(text(await c.read("/account")), /new\)/);
  assert.match((await app.browser().visit(MESSAGES)).headers.get("location"), /\/auth\/login/);
});

test("without the broker the shop goes on, and the messages come later", async () => {
  const c = await shopper();
  app.broker.cut();
  const { status, location } = await c.buy();
  assert.equal(status, 303);
  assert.match(text(await c.read(location)), /Your order is confirmed/);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.match(text(await c.read(MESSAGES)), /nothing here yet/);
  // The Order Service even restarts meanwhile. What it wrote down is still there.
  await app.services.order.stop();
  await app.services.order.start();
  app.broker.restore();
  await eventually(c, MESSAGES, /is confirmed/);
});

test("messages wait for the Notification Service, and nothing else does", async () => {
  const c = await shopper();
  await app.services.notification.stop();
  assert.equal((await c.buy()).status, 303);
  assert.match(text(await c.read(MESSAGES)), /can't be shown right now/);
  assert.match(text(await c.read("/account")), /Your account[\s\S]*Addresses/);
  await app.services.notification.start();
  const html = await eventually(c, MESSAGES, /is confirmed/);
  assert.equal(html.match(/is confirmed/g).length, 1);
});

test("the API works from outside, and shows no more than it should", async () => {
  const p = await sell("4.00");
  const sub = `auth0|${randomUUID()}`;
  const token = app.idp.apiToken(app.audience, sub, {});
  const api = async (method, path, { as = token, body, headers } = {}) => {
    const res = await fetch(`${app.api}${path}`, {
      method, headers: { ...(as && { authorization: `Bearer ${as}` }), ...(body && { "content-type": "application/json" }), ...headers },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, headers: res.headers, data: await res.json().catch(() => null) };
  };
  assert.equal((await api("GET", `/products/${p.slug}`, { as: null })).data.id, p.id);
  assert.equal((await api("GET", "/orders", { as: null })).status, 401);
  assert.equal((await api("GET", "/admin/orders")).data.code, "MISSING_PERMISSION");
  const outside = new URL(app.api).origin;
  for (const path of ["/internal/stock?ids=1", "/api/internal/stock?ids=1", "/v1/products"]) {
    assert.equal((await fetch(outside + path)).status, 404, path);
  }

  // An order from start to end, and its trace through the logs.
  await api("GET", "/users/me");
  const saved = await api("POST", "/users/me/addresses", { body: { ...address, line2: undefined } });
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  assert.equal((await fetch(outside + saved.headers.get("location"), { headers: { authorization: `Bearer ${token}` } })).status, 200);
  await api("PUT", `/carts/current/items/${p.id}`, { body: { quantity: 1 } });
  const quote = (await api("GET", "/checkout")).data;
  const id = randomUUID();
  const order = { cartVersion: quote.cartVersion, total: quote.total, addressId: saved.data.id, paymentMethod: "test_approve" };
  const placed = await api("POST", "/orders", { body: order, headers: { "idempotency-key": randomUUID(), "x-request-id": id } });
  assert.equal(placed.status, 201, JSON.stringify(placed.data));
  const expected = ["/api/v1/orders", "/v1/orders", "/internal/reservations/:reservationId"];
  const routes = () => app.output.log.split("\n").filter((l) => l.includes(id) && l.includes('"request"')).map((l) => JSON.parse(l).route);
  // A line is written just after the answer is sent.
  await until(() => expected.every((route) => routes().includes(route)));
});

test("without the gateway the shop says so, and recovers", async () => {
  const c = await shopper();
  await app.gateway.stop();
  assert.match(text(await c.read("/cart")), /can't be shown right now/);
  assert.match(text(await c.read(`/products?q=${randomUUID()}`)), /can't be shown right now/);
  await app.gateway.start();
  assert.match(text(await c.read("/cart")), /\$20\.00/);
});

test("tokens and customers stay out of the logs", async () => {
  for (const token of app.idp.control.issued) assert.ok(!app.output.log.includes(token));
  assert.doesNotMatch(app.output.log, /Riley|Main Street|@example\.com/);
});

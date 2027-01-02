// The catalog against the real Product Service and PostgreSQL: staff prepare a
// product and publish it, visitors find it.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { formBody } from "./browser.mjs";
import { launch } from "./harness.mjs";

let app, staff, visitor, categoryId;
const tag = randomUUID().slice(0, 8);
const category = { name: `Tools ${tag}`, slug: `tools-${tag}`, position: "3" };
const LIST = `/products?category=${category.slug}`;
const NEW = "/admin/products/new";

const product = (fields = {}) => {
  const id = randomUUID().slice(0, 8);
  return { name: `Hammer ${id}`, sku: `H-${id}`, slug: "", price: "12.5", categoryId, description: "Drives nails.",
    imageUrl: "", imageAlt: "", ...fields };
};
const slugOf = (p) => p.name.toLowerCase().replaceAll(" ", "-");
const names = (html) => [...html.matchAll(/href="\/products\/([a-z0-9-]+)"/g)].map((m) => m[1]);
/** Pages are streamed, so for browsers the status is 200 by the time a product
 * turns out to be missing, and a tag tells search engines. Simple crawlers, which
 * get the page in one piece, get a 404. */
async function isMissing(path) {
  const html = await visitor.read(path);
  assert.match(html, /<meta name="robots" content="noindex"/, path);
  assert.match(html, /Page not found/, path);
  const crawler = await visitor.visit(path, { headers: { "user-agent": "Twitterbot" } });
  assert.equal(crawler.status, 404, path);
}
/** Add a product through the form. Returns the path of its admin page. */
async function add(p, publish = true) {
  const { status, location, html } = await staff.submit(NEW, "Save product", p);
  assert.equal(status, 303, html.match(/role="alert"[^>]*>[^<]*/)?.[0]);
  const path = new URL(location, app.base).pathname;
  if (publish) assert.equal((await staff.submit(path, "Publish")).status, 303);
  return path;
}

before(async () => {
  app = await launch({ services: ["product"] });
  staff = app.browser();
  visitor = app.browser();
  await staff.signIn("avery");
  assert.equal((await staff.submit("/admin/categories", "Add category", category)).status, 303);
  categoryId = new RegExp(`<option value="([0-9a-f-]{36})"[^>]*>${category.name}`).exec(await staff.read(NEW))[1];
});
after(() => app?.stop());

test("a product goes from draft to the shop, changes there, and is withdrawn", async () => {
  const p = product({ description: "First line\r\nSecond line", imageUrl: "https://img.example/h.jpg", imageAlt: "A claw hammer" });
  const shop = `/products/${slugOf(p)}`;
  const admin = await add(p, false);
  assert.match(await staff.read(admin), /customers can(&#x27;|')t see it/);
  await isMissing(shop);
  assert.deepEqual(names(await visitor.read(LIST)), []);

  await staff.submit(admin, "Publish");
  // At once, although the shop had just kept "not found" and an empty list.
  const html = await visitor.read(shop);
  assert.doesNotMatch(html, /noindex/);
  for (const text of [`<title>${p.name}`, "$12.50", "First line\nSecond line", p.sku, category.name, 'alt="A claw hammer"']) {
    assert.ok(html.includes(text), text);
  }
  assert.deepEqual(names(await visitor.read(LIST)), [slugOf(p)]);

  await staff.submit(admin, "Save product", { ...p, slug: slugOf(p), price: "9.99" });
  assert.match(await visitor.read(shop), /\$9\.99/);

  await staff.submit(admin, "Withdraw");
  await isMissing(shop);
  assert.deepEqual(names(await visitor.read(LIST)), []);
});

test("visitors search, filter, sort and page", async () => {
  const word = `zeb${tag}`;
  const items = ["5.00", "50.00", "9.00"].map((price) => product({ price, description: `Made of ${word}.` }));
  for (const p of items) await add(p);
  const [five, fifty, nine] = items.map(slugOf);
  const found = async (query) => names(await visitor.read(`/products?${query}`));
  assert.deepEqual(await found(`q=${word}`), [nine, fifty, five]);
  assert.deepEqual(await found(`q=${word}&sort=price`), [five, nine, fifty]);
  assert.deepEqual(await found(`q=${word}&minPrice=5.5&maxPrice=50&sort=-price`), [fifty, nine]);
  assert.deepEqual(await found(`q=${word}&category=other`), []);
  assert.match(await visitor.read("/products?q=nothing-like-this"), /No products match/);

  for (let i = 0; i < 23; i++) await add(product({ description: `Made of ${word}.` }));
  const first = await visitor.read(`/products?q=${word}`);
  const next = /href="([^"]*cursor=[^"]*)"/.exec(first)[1].replaceAll("&amp;", "&");
  const second = await visitor.read(next);
  assert.equal(new Set([...names(first), ...names(second)]).size, 26);
  assert.match(second, /Back to the start/);
});

test("odd addresses are not errors", async () => {
  for (const query of ["cursor=abc", "sort=evil", "minPrice=abc", "q=%00", "q=%27%3B--", "category=../../admin", "q=a&q=b", "limit=9999"]) {
    assert.equal((await visitor.visit(`/products?${query}`)).status, 200, query);
  }
  for (const slug of ["..%2F..%2Fadmin%2Fproducts", "%3Cscript%3E", "UPPER", "a".repeat(200)]) {
    await isMissing(`/products/${slug}`);
  }
  const html = await visitor.read(`/products?q=${encodeURIComponent('"><script>alert(1)</script>')}`);
  assert.doesNotMatch(html, /<script>alert/);
});

test("a mistake is shown by its field, and nothing typed is lost", async () => {
  const { status, html } = await staff.submit(NEW, "Save product", product({ name: "Kept Name", price: "12,5", imageAlt: "Only words" }));
  assert.equal(status, 200);
  assert.match(html, /id="price-error"[^>]*>Enter a price above zero/);
  assert.match(html, /id="imageUrl-error"/);
  assert.match(html, /value="Kept Name"/);
  assert.match(html, new RegExp(`<option value="${categoryId}" selected=""`));

  const taken = product();
  await add(taken, false);
  const again = await staff.submit(NEW, "Save product", product({ sku: taken.sku }));
  assert.match(again.html, /id="sku-error"[^>]*>This article number is already used/);
});

test("an editor who opened an older version overwrites nothing", async () => {
  const p = product();
  const admin = await add(p, false);
  const old = await staff.read(admin);
  await staff.submit(admin, "Save product", { ...p, slug: slugOf(p), price: "20.00" });
  const send = (button, fields) => staff.visit(admin, { method: "POST", body: formBody(old, button, fields) }).then((r) => r.text());
  assert.match(await send("Save product", { ...p, slug: slugOf(p), price: "30.00" }), /Somebody else changed this product/);
  assert.match(await send("Publish"), /Somebody else changed this product/);
  assert.match(await staff.read(admin), /value="20\.00"/);
  assert.match(await staff.read(admin), /Draft/);
});

test("a category with products stays, an empty one goes", async () => {
  await add(product(), false);
  const page = "/admin/categories";
  const nth = () => staff.read(page).then((html) => {
    const forms = html.split("<form").slice(1).map((f) => f.split("</form>")[0]);
    const saves = forms.filter((f) => f.includes(">Save<"));
    return (name) => saves.findIndex((f) => f.includes(`value="${name}"`));
  });
  const refused = await staff.submit(page, "Delete", {}, (await nth())(category.name));
  assert.match(refused.html, /still has products/);
  const spare = `Spare ${tag}`;
  await staff.submit(page, "Add category", { name: spare, slug: "", position: "9" });
  assert.match(await visitor.read("/products"), new RegExp(`<option value="spare-${tag}"`));
  await staff.submit(page, "Delete", {}, (await nth())(spare));
  assert.doesNotMatch(await staff.read(page), new RegExp(spare));
});

test("only staff with the permission get in, whatever they send", async () => {
  const p = product();
  const admin = await add(p, false);
  const page = await staff.read(admin);
  const customer = app.browser();
  await customer.signIn("casey");
  for (const path of ["/admin/products", NEW, admin, "/admin/categories"]) {
    assert.equal((await visitor.visit(path)).status, 307, path);
    const res = await customer.visit(path);
    assert.equal(res.status, 403, path);
    assert.doesNotMatch(await res.text(), new RegExp(p.name), path);
  }
  // The admin's own forms, sent by others, also to a page that is open to all.
  const partial = app.browser();
  await partial.signIn("parker");
  for (const who of [visitor, customer, partial]) {
    for (const path of [admin, "/products"]) {
      const res = await who.visit(path, { method: "POST", body: formBody(page, "Publish") });
      assert.doesNotMatch(await res.text(), new RegExp(p.name));
    }
  }
  assert.match(await staff.read(admin), /Draft/);
  assert.match(await partial.read("/admin/products"), /not the permission to manage the catalog/);
});

test("without the Product Service the shop says so, and recovers", async () => {
  const p = product();
  await add(p);
  const shop = `/products/${slugOf(p)}`;
  assert.match(await visitor.read(shop), /Drives nails/);
  await app.services.product.stop();
  assert.match(await visitor.read(shop), /Drives nails/); // from the cache
  const unseen = `/products?q=${randomUUID()}`;
  assert.match(await visitor.read(unseen), /catalog can(&#x27;|')t be shown right now/);
  assert.match(await visitor.read("/products/not-seen-before"), /can(&#x27;|')t be shown right now/);
  assert.match(await staff.read("/admin/products"), /can(&#x27;|')t be reached/);
  await app.services.product.start();
  assert.match(await visitor.read(unseen), /No products match/); // the failure wasn't kept
});

test("tokens stay out of pages and logs", async () => {
  const seen = [await staff.read("/admin/products"), await staff.read(NEW), app.output.log].join("\n");
  assert.ok(app.idp.control.issued.length > 0);
  for (const token of app.idp.control.issued) assert.ok(!seen.includes(token));
});

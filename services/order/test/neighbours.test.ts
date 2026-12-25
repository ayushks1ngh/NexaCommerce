import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { neighbours } from "../src/neighbours.js";

// What goes over the wire. The end-to-end tests use the real services.

let answer: { status: number; body: unknown } | "never";
let seen: IncomingMessage[] = [];
const server = createServer((req, res) => {
  seen.push(req);
  if (answer !== "never") res.writeHead(answer.status, { "content-type": "application/json" }).end(JSON.stringify(answer.body));
});
let n: ReturnType<typeof neighbours>;
beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  n = neighbours({ users: `${url}/u`, products: `${url}/p`, carts: `${url}/c` });
});
afterAll(() => {
  server.close();
  server.closeAllConnections();
});
beforeEach(() => void (seen = []));

const asker = { authorization: "Bearer t", requestId: "r-1" };
const everyone = () => [n.customerId(asker), n.address("a", asker), n.cart(asker), n.products(["x"], "r-1")];

it("asks as the customer, except for products, which are public", async () => {
  answer = { status: 200, body: { id: "7", items: [] } };
  await Promise.all(everyone());
  await n.emptyCart(4, asker);
  expect(seen.map((r) => [r.method, r.url, r.headers.authorization]).sort()).toEqual([
    ["DELETE", "/c/v1/carts/current", "Bearer t"],
    ["GET", "/c/v1/carts/current", "Bearer t"],
    ["GET", "/p/v1/products?limit=100&ids=x", undefined],
    ["GET", "/u/v1/users/me", "Bearer t"],
    ["GET", "/u/v1/users/me/addresses/a", "Bearer t"],
  ]);
  expect(seen.every((r) => r.headers["x-request-id"] === "r-1")).toBe(true);
  expect(seen.at(-1)!.headers["if-match"]).toBe('"4"');
});

it("tells a missing address and a suspended account from a failure", async () => {
  answer = { status: 404, body: { code: "ADDRESS_NOT_FOUND" } };
  expect(await n.address("a", asker)).toBeNull();
  answer = { status: 403, body: { code: "ACCOUNT_SUSPENDED" } };
  await expect(n.customerId(asker)).rejects.toMatchObject({ status: 403, code: "ACCOUNT_SUSPENDED" });
});

it("uses only what the other services' contracts promise", () => {
  const promised = (service: string, path: string) =>
    JSON.parse(readFileSync(new URL(`../../${service}/openapi.json`, import.meta.url), "utf8")).paths[path].get.responses["200"]
      .content["application/json"].schema;
  const has = (...fields: string[]) => expect.arrayContaining(fields);
  expect(promised("user", "/v1/users/me").required).toEqual(has("id"));
  expect(promised("user", "/v1/users/me/addresses/{addressId}").required).toEqual(
    has("recipientName", "line1", "line2", "city", "region", "postalCode", "countryCode"),
  );
  const cart = promised("cart", "/v1/carts/current");
  expect(cart.required).toEqual(has("id", "version", "items"));
  expect(cart.properties.items.items.required).toEqual(has("productId", "name", "quantity"));
  expect(promised("product", "/v1/products").properties.items.items.required).toEqual(has("id", "sku", "name", "price"));
});

it("keeps only the address of an address", async () => {
  const address = { recipientName: "A", line1: "B", line2: null, city: "C", region: null, postalCode: null, countryCode: "DE" };
  answer = { status: 200, body: { ...address, id: "1", isDefault: true, createdAt: "x" } };
  expect(await n.address("1", asker)).toEqual(address);
});

it.each([
  ["an error", { status: 500, body: { id: "7", items: [] } }],
  ["a refusal it doesn't know", { status: 401, body: { code: "UNAUTHENTICATED" } }],
  ["silence", "never" as const],
])("treats %s as unavailable", async (_, a) => {
  answer = a;
  for (const result of await Promise.allSettled(everyone())) {
    expect(result).toMatchObject({ status: "rejected", reason: { status: 503, code: "CHECKOUT_UNAVAILABLE" } });
  }
});

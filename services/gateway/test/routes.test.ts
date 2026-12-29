import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { publicContract, routes } from "../src/contract.js";
import { SERVICES } from "../src/services.js";
import { startGateway, startServices } from "./harness.js";

let up: Awaited<ReturnType<typeof startServices>>;
let g: Awaited<ReturnType<typeof startGateway>>;
let bearer: { authorization: string };
beforeAll(async () => {
  up = await startServices();
  g = await startGateway(up.origins);
  bearer = { authorization: `Bearer ${await g.token("auth0|a")}` };
});
afterAll(async () => (await g.stop(), up.stop()));
beforeEach(() => void (up.seen.length = 0));

const contract = (service: string) => JSON.parse(readFileSync(new URL(`../../${service}/openapi.json`, import.meta.url), "utf8"));

it("has a contract that matches those of the services", () => {
  const file = JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"));
  expect(publicContract(), "run `npm run openapi` in services/gateway").toEqual(file);
});

it("publishes everything under /v1/, and nothing else", () => {
  const theirs = SERVICES.flatMap((service) =>
    Object.entries(contract(service).paths).flatMap(([path, operations]) =>
      Object.keys(operations as object).map((method) => `${service} ${method.toUpperCase()} ${path}`)));
  const internal = theirs.filter((r) => r.includes(" /internal/"));
  expect(internal.length).toBeGreaterThan(0);
  expect(routes().map((r) => `${r.service} ${r.method} ${r.path.replace("/api", "")}`).sort())
    .toEqual(theirs.filter((r) => !internal.includes(r)).sort());
});

it("lets strangers read these, and only these", () => {
  // Written out, so that opening another one is a decision somebody sees.
  expect(routes().filter((r) => !r.signIn).map((r) => `${r.method} ${r.path}`).sort()).toEqual([
    "GET /api/v1/categories",
    "GET /api/v1/products",
    "GET /api/v1/products/{product}",
    "GET /api/v1/stock",
  ]);
});

it("refuses to publish what it doesn't understand", () => {
  const doc = (paths: object, schemas = {}) => ({ paths, components: { schemas } });
  const op = (security?: object[]) => ({ responses: {}, ...(security && { security }) });
  const merge = (user: object, cart: object = doc({})) => () => publicContract({ user, cart });
  expect(merge(doc({ "/v1/x": { get: op([{ serviceKey: [] }]) } }))).toThrow(/\/v1\/x/);
  expect(merge(doc({ "/v2/x": { get: op() } }))).toThrow(/\/v2\/x/);
  expect(merge(doc({ "/v1/x": { post: op() } }))).toThrow(/POST .*\/v1\/x.*without sign-in/);
  expect(merge(doc({ "/v1/x": { get: op() } }), doc({ "/v1/x": { post: op([{ accessToken: [] }]) } }))).toThrow(/both/);
  expect(merge(doc({}, { A: { type: "string" } }), doc({}, { A: { type: "number" } }))).toThrow(/A/);
});

it("passes every route to its service", async () => {
  for (const route of routes()) {
    up.seen.length = 0;
    const path = route.path.replace(/\{\w+\}/g, "a%2Fb%20c");
    const body = ["POST", "PUT", "PATCH"].includes(route.method) ? '{"a": 1}' : undefined;
    const res = await g.send(route.method, `${path}?q=x%26y&limit=2`,
      { ...(route.signIn && bearer), ...(body && { "content-type": "application/json", "content-length": String(body.length) }) }, body);
    expect(res.status, path).toBe(200);
    expect(up.seen, path).toEqual([
      expect.objectContaining({ service: route.service, method: route.method, url: `${path.replace("/api", "")}?q=x%26y&limit=2`, body: body ?? "" }),
    ]);
  }
});

it("has nothing at any other address", async () => {
  const wrong = [
    ["GET", "/"], ["GET", "/v1/products"], ["GET", "/api/v1"], ["GET", "/api/v2/products"], ["GET", "/api/v1/products/"], ["GET", "/API/v1/products"],
    ["GET", "/internal/stock?ids=1"], ["GET", "/api/internal/stock"], ["GET", "/api/v1/internal/stock"],
    ["PUT", "/internal/reservations/1"], ["DELETE", "/api/v1/orders/1"], ["HEAD", "/api/v1/products"], ["TRACE", "/api/v1/products"],
    ["GET", "/api/v1/users/health/ready"], ["GET", "//internal/stock"],
  ] as const;
  for (const [method, path] of wrong) {
    const res = await g.send(method, path, { ...bearer });
    expect(res.status, `${method} ${path}`).toBe(404);
  }
  expect(up.seen).toEqual([]);
});

it("can't be led to another address by an odd one", async () => {
  const product = (id: string) => `/api/v1/products/${id}`;
  const odd = [
    "..", ".", "%2e%2e", "%2E.", "..%2f..%2finternal%2fstock", "..%5c..%5cinternal%5cstock", "..\\..\\internal\\stock",
    "../../internal/stock", "%2e%2e/%2e%2e/internal/stock", "%252e%252e%252finternal", "x%00", "@127.0.0.1", "x;a=b", "x%23y", "%zz",
  ];
  for (const id of odd) {
    const line = await g.raw(`GET ${product(id)} HTTP/1.1\r\nhost: x\r\nauthorization: ServiceKey k\r\n\r\n`);
    expect(line, id).toMatch(/ (200|400|404) /);
  }
  await g.raw("GET http://127.0.0.1:1/api/v1/products HTTP/1.1\r\nhost: x\r\n\r\n");
  expect(up.seen.length).toBeGreaterThan(3);
  for (const s of up.seen) {
    // What the service would make of it.
    expect(new URL(s.url, "http://x").pathname).toMatch(/^\/v1\/products(\/[^/\\]+)?$/);
    expect(s.service).toBe("product");
  }
});

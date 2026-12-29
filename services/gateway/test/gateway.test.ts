import { randomUUID } from "node:crypto";
import { request } from "node:http";
import { until } from "@nexacommerce/service-kit/testing";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { startGateway, startServices } from "./harness.js";

let up: Awaited<ReturnType<typeof startServices>>;
let g: Awaited<ReturnType<typeof startGateway>>;
let token: string;
const ok = (_: unknown, res: import("node:http").ServerResponse) => void res.setHeader("content-type", "application/json").end('{"a":1}');
beforeAll(async () => {
  up = await startServices();
  g = await startGateway(up.origins, { timeoutMs: 300, slowTimeoutMs: 900 });
  token = await g.token("auth0|a");
});
afterAll(async () => (await g.stop(), up.stop()));
beforeEach(() => {
  up.seen.length = 0;
  up.answer = ok;
});
const signedIn = (more = {}) => ({ authorization: `Bearer ${token}`, ...more });
const JSON_TYPE = { "content-type": "application/json" };
const problem = (res: { text: string }) => JSON.parse(res.text);

it("asks for a valid token before a service hears of the request", async () => {
  const other = g.newKey("k1");
  const bad = {
    none: "", basic: "Basic YTpi", "a service key": `ServiceKey ${"k".repeat(32)}`, garbage: "Bearer a.b.c",
    "signed by somebody else": `Bearer ${await g.token("auth0|a", { key: other })}`,
    expired: `Bearer ${await g.token("auth0|a", { expires: -60 })}`,
    "for another API": `Bearer ${await g.token("auth0|a", { claims: { aud: "https://else.example" } })}`,
  };
  for (const [name, authorization] of Object.entries(bad)) {
    const res = await g.send("GET", "/api/v1/orders", authorization ? { authorization } : {});
    expect(res.status, name).toBe(401);
    expect(problem(res).code).toBe("UNAUTHENTICATED");
    expect(res.headers["www-authenticate"]).toBe("Bearer");
  }
  expect(up.seen).toEqual([]);
});

it("leaves what somebody may do to the service", async () => {
  up.answer = (_, res) => void res.writeHead(403, { "content-type": "application/problem+json" }).end('{"code":"MISSING_PERMISSION"}');
  const res = await g.send("GET", "/api/v1/admin/orders", signedIn());
  expect(res).toMatchObject({ status: 403, text: '{"code":"MISSING_PERMISSION"}', headers: { "content-type": "application/problem+json" } });
  expect(up.seen[0]!.headers.authorization).toBe(`Bearer ${token}`);
});

it("passes on the headers our API has, and no others", async () => {
  const theirs = { "if-match": '"3"', "idempotency-key": "k", accept: "application/json" };
  const not = { cookie: "a=b", "x-forwarded-for": "1.2.3.4", forwarded: "for=1.2.3.4", "x-user-id": "admin", host: "evil.example", "x-http-method-override": "DELETE" };
  await g.send("POST", "/api/v1/orders", signedIn({ ...JSON_TYPE, ...theirs, ...not }), "{}");
  const { headers } = up.seen[0]!;
  expect(headers).toMatchObject({ ...theirs, ...JSON_TYPE, authorization: `Bearer ${token}`, host: up.origins.order.slice(7) });
  for (const name of Object.keys(not).filter((n) => n !== "host")) expect(headers).not.toHaveProperty(name);

  // A public route has no use for a token, whoever sent it.
  await g.send("GET", "/api/v1/products", signedIn());
  expect(up.seen[1]!.headers).not.toHaveProperty("authorization");
});

it("gives back the answer, with addresses that work from outside", async () => {
  up.answer = (_, res) => void res.writeHead(201, {
    ...JSON_TYPE, etag: '"1"', location: "/v1/orders/7", "cache-control": "public, max-age=60", "set-cookie": "a=b", server: "secret/1.0", "x-internal": "1",
  }).end('{"id":7}');
  const res = await g.send("POST", "/api/v1/orders", signedIn(JSON_TYPE), "{}");
  expect(res).toMatchObject({ status: 201, text: '{"id":7}' });
  expect(res.headers).toMatchObject({ etag: '"1"', location: "/api/v1/orders/7", "cache-control": "public, max-age=60", "x-content-type-options": "nosniff" });
  for (const name of ["set-cookie", "server", "x-internal"]) expect(res.headers).not.toHaveProperty(name);

  up.answer = (_, res) => void res.writeHead(204).end();
  expect(await g.send("DELETE", "/api/v1/carts/current", signedIn())).toMatchObject({ status: 204, text: "" });
  expect((await g.send("DELETE", "/api/v1/carts/current", signedIn())).headers["cache-control"]).toBe("no-store");

  // Never followed, and never shown: it would say where our services are.
  up.answer = (_, res) => void res.writeHead(302, { location: `${up.origins.inventory}/internal/stock` }).end();
  const redirect = await g.send("GET", "/api/v1/products");
  expect(redirect.status).toBe(302);
  expect(redirect.headers).not.toHaveProperty("location");
  expect(up.seen.at(-1)!.service).toBe("product");
});

it("uses one request ID everywhere", async () => {
  const id = randomUUID();
  const res = await g.send("GET", "/api/v1/products", { "x-request-id": id });
  expect(res.headers["x-request-id"]).toBe(id);
  expect(up.seen[0]!.headers["x-request-id"]).toBe(id);
  expect(g.log.some((l) => l.includes(id) && l.includes('"status":200'))).toBe(true);

  const odd = await g.send("GET", "/api/v1/products", { "x-request-id": "<script>" });
  expect(odd.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  expect(up.seen[1]!.headers["x-request-id"]).toBe(odd.headers["x-request-id"]);
  const refused = await g.send("GET", "/api/v1/orders");
  expect(problem(refused).traceId).toBe(refused.headers["x-request-id"]);
});

it("refuses content that is too large or not JSON, however it is sent", async () => {
  const large = JSON.stringify({ a: "x".repeat(20_000) });
  const post = (headers: object, body: string) => g.send("POST", "/api/v1/orders", signedIn(headers), body);
  expect((await post({ ...JSON_TYPE, "content-length": String(large.length) }, large)).status).toBe(413);
  expect((await post({ ...JSON_TYPE, "transfer-encoding": "chunked" }, large)).status).toBe(413);
  for (const type of ["application/x-www-form-urlencoded", "text/plain"]) {
    const res = await post({ "content-type": type }, "a=b");
    expect(res.status, type).toBe(415);
    expect(res.headers["content-type"]).toMatch("application/problem+json");
  }
  expect(up.seen).toEqual([]);
  // What is in it is the service's business.
  await post(JSON_TYPE, "{nonsense");
  expect(up.seen[0]!.body).toBe("{nonsense");
});

it("doesn't wait for ever, and doesn't ask twice", async () => {
  up.answer = () => {};
  const started = Date.now();
  const res = await g.send("GET", "/api/v1/products");
  expect(res.status).toBe(504);
  expect(problem(res)).toMatchObject({ code: "SERVICE_TIMEOUT", title: "Took too long" });
  expect(Date.now() - started).toBeLessThan(800);
  expect(up.seen.length).toBe(1);

  // Also when it starts to answer and then stops.
  up.answer = (_, r) => void r.writeHead(200, JSON_TYPE).write('{"a":');
  expect((await g.send("GET", "/api/v1/products")).status).toBe(504);

  // Placing an order asks several services in turn, and may take longer.
  up.answer = (req, r) => void setTimeout(() => ok(req, r), 500);
  expect((await g.send("POST", "/api/v1/orders", signedIn(JSON_TYPE), "{}")).status).toBe(200);
  expect((await g.send("GET", "/api/v1/orders", signedIn())).status).toBe(504);
});

it("says so when a service is away, and still serves the others", async () => {
  const some = await startGateway({ ...up.origins, order: "http://127.0.0.1:1" });
  const auth = { authorization: `Bearer ${await some.token("auth0|a")}` };
  const res = await some.send("GET", "/api/v1/orders", auth);
  expect(res.status).toBe(502);
  expect(problem(res).code).toBe("SERVICE_UNAVAILABLE");
  expect(res.text).not.toMatch(/127\.0\.0\.1|ECONN|:1\b/);
  expect((await some.send("GET", "/api/v1/products")).status).toBe(200);
  expect((await some.send("GET", "/health/ready")).status).toBe(200);
  await some.stop();

  // An answer that breaks off is no answer.
  up.answer = (_, r) => {
    r.writeHead(200, { ...JSON_TYPE, "content-length": "100" }).write('{"a":');
    setTimeout(() => r.destroy(), 20);
  };
  expect((await g.send("GET", "/api/v1/products")).status).toBe(502);
});

it("stops asking when the caller has gone", async () => {
  const slow = await startGateway(up.origins, { timeoutMs: 20_000 });
  let gone = false;
  up.answer = (_, res) => void res.on("close", () => (gone = true));
  const req = request({ host: "127.0.0.1", port: slow.port, path: "/api/v1/products", agent: false }).on("error", () => {});
  req.end();
  await until(() => up.seen.length === 1);
  req.destroy();
  await until(() => gone);
  await slow.stop();
});

it("answers 503, not 401, while Auth0 can't be asked", async () => {
  const cold = await startGateway(up.origins);
  cold.provider.down = true;
  const res = await cold.send("GET", "/api/v1/orders", { authorization: `Bearer ${await cold.token("auth0|a")}` });
  expect(problem(res)).toMatchObject({ status: 503, code: "IDENTITY_UNAVAILABLE" });
  expect((await cold.send("GET", "/api/v1/products")).status).toBe(200);
  await cold.stop();
});

it("isn't for other websites' scripts", async () => {
  const origin = { origin: "https://evil.example", "access-control-request-method": "GET" };
  const res = await g.send("GET", "/api/v1/products", origin);
  const asked = await g.send("OPTIONS", "/api/v1/products", origin);
  expect(asked.status).toBe(404);
  for (const r of [res, asked]) expect(Object.keys(r.headers).filter((h) => h.startsWith("access-control"))).toEqual([]);
});

it("keeps tokens, searches and addresses of services out of the log", async () => {
  up.answer = () => {};
  await g.send("GET", "/api/v1/products?q=private-search");
  await g.send("GET", "/api/v1/orders", signedIn());
  const log = g.log.join("");
  expect(log).toContain("service didn't answer");
  expect(log).not.toContain(token);
  expect(log).not.toContain("private-search");
  expect(log).not.toContain("auth0|a");
});

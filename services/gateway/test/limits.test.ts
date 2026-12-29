import { afterAll, beforeAll, expect, it } from "vitest";
import { startGateway, startServices } from "./harness.js";

let up: Awaited<ReturnType<typeof startServices>>;
beforeAll(async () => void (up = await startServices()));
afterAll(() => up.stop());

const start = async () => {
  const g = await startGateway(up.origins, { perMinute: 3, unlimited: ["10.0.0.0/8", "::1"] });
  /** From an address, and as somebody. */
  const get = async (remoteAddress: string, url: string, token?: string) => {
    const res = await g.app.inject({ url, remoteAddress, headers: { "x-forwarded-for": "10.0.0.1", ...(token && { authorization: `Bearer ${token}` }) } });
    return { status: res.statusCode, headers: res.headers, body: res.json() };
  };
  const statuses = async (n: number, ...args: Parameters<typeof get>) => {
    const all = [];
    for (let i = 0; i < n; i++) all.push((await get(...args)).status);
    return all;
  };
  return { ...g, get, statuses };
};

it("limits an address, whatever it asks for", async () => {
  const g = await start();
  expect(await g.statuses(2, "1.1.1.1", "/api/v1/products")).toEqual([200, 200]);
  expect(await g.statuses(1, "1.1.1.1", "/nothing")).toEqual([404]);
  const seen = up.seen.length;
  const res = await g.get("1.1.1.1", "/api/v1/products");
  expect(res).toMatchObject({ status: 429, body: { code: "TOO_MANY_REQUESTS", title: "Too many requests" } });
  expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
  expect(Number(res.headers["retry-after"])).toBeLessThanOrEqual(60);
  expect(await g.statuses(1, "1.1.1.1", "/nothing")).toEqual([429]);
  expect(up.seen.length).toBe(seen);
  // The others don't notice, and neither do health checks.
  expect(await g.statuses(1, "1.1.1.2", "/api/v1/products")).toEqual([200]);
  expect(await g.statuses(5, "1.1.1.1", "/health/ready")).toEqual([200, 200, 200, 200, 200]);
  await g.stop();
});

it("counts guesses at a token too", async () => {
  const g = await start();
  expect(await g.statuses(4, "1.1.1.1", "/api/v1/orders", "a.b.c")).toEqual([401, 401, 401, 429]);
  await g.stop();
});

it("takes a home's whole IPv6 network for one address", async () => {
  const g = await start();
  const all = [];
  for (const n of [1, 2, 3, 4]) all.push(...(await g.statuses(1, `2001:db8:1:1::${n}`, "/api/v1/products")));
  expect(all).toEqual([200, 200, 200, 429]);
  expect(await g.statuses(1, "2001:db8:1:2::1", "/api/v1/products")).toEqual([200]);
  await g.stop();
});

it("doesn't limit our web server's address, but does limit each person behind it", async () => {
  const g = await start();
  const [a, b] = [await g.token("auth0|a"), await g.token("auth0|b")];
  for (const web of ["10.1.2.3", "::ffff:10.1.2.3", "::1"]) {
    expect(await g.statuses(5, web, "/api/v1/products"), web).toEqual([200, 200, 200, 200, 200]);
  }
  expect(await g.statuses(4, "10.1.2.3", "/api/v1/orders", a)).toEqual([200, 200, 200, 429]);
  // Another address or another token doesn't help, and nobody else is affected.
  expect(await g.statuses(1, "10.9.9.9", "/api/v1/orders", await g.token("auth0|a", { expires: 700 }))).toEqual([429]);
  expect(await g.statuses(1, "10.1.2.3", "/api/v1/orders", b)).toEqual([200]);
  await g.stop();
});

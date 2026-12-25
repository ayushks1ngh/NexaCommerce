import { createHmac, randomUUID } from "node:crypto";
import { contractOf } from "@nexacommerce/service-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AUDIENCE, startService, type Service } from "./harness.js";

let s: Service;
beforeAll(async () => void (s = await startService()));
afterAll(() => s.stop());

const profile = (authorization?: string, app = s.app) =>
  app.inject({ url: "/v1/users/me", headers: { ...(authorization && { authorization }) } });

/** Every operation in the contract, so a new route can't be forgotten here. */
async function operations() {
  const { paths } = (await contractOf(s.app)) as { paths: Record<string, object> };
  return Object.entries(paths).flatMap(([path, methods]) =>
    Object.keys(methods).map((method) => ({
      method: method.toUpperCase() as "GET",
      url: path.replace(/\{\w+\}/g, randomUUID()),
    })),
  );
}

describe("access", () => {
  it("refuses every operation without a token, before reading the content", async () => {
    const all = await operations();
    expect(all.length).toBeGreaterThanOrEqual(9);
    for (const op of all) {
      const res = await s.app.inject({ ...op, ...(op.method !== "GET" && { payload: "{", headers: { "content-type": "application/json" } }) });
      expect(res.statusCode, `${op.method} ${op.url}`).toBe(401);
      expect(res.headers["www-authenticate"]).toBe("Bearer");
      expect(res.headers["content-type"]).toContain("application/problem+json");
      expect(res.json()).toMatchObject({ status: 401, code: "UNAUTHENTICATED", traceId: res.headers["x-request-id"] });
    }
  });

  it("refuses tokens that aren't a valid, current token for this API", async () => {
    const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const claims = { iss: s.issuer, aud: AUDIENCE, sub: "auth0|x", exp: Math.floor(Date.now() / 1000) + 600 };
    const publicKey = s.key.publicKey.export({ type: "spki", format: "pem" });
    const hs256 = `${b64({ alg: "HS256", kid: "k1" })}.${b64(claims)}`;
    const valid = await s.token("auth0|x");
    const [head, body] = (await s.token("auth0|other")).split(".");
    const bad = {
      expired: await s.token("auth0|x", { expires: -60 }),
      "not valid yet": await s.token("auth0|x", { claims: { nbf: claims.exp } }),
      "other issuer": await s.token("auth0|x", { claims: { iss: "https://evil.example/" } }),
      "other audience, like an ID token": await s.token("auth0|x", { claims: { aud: "web-client-id" } }),
      "no subject": await s.token("auth0|x", { claims: { sub: undefined } }),
      "no expiry": await s.token("auth0|x", { claims: { exp: undefined } }),
      "someone else's key": await s.token("auth0|x", { key: s.newKey("k1") }),
      "unknown key": await s.token("auth0|x", { key: s.newKey("k9") }),
      "another algorithm": await s.token("auth0|x", { alg: "RS512" }),
      unsigned: `${b64({ alg: "none" })}.${b64(claims)}.`,
      "public key used as a shared secret": `${hs256}.${createHmac("sha256", publicKey).update(hs256).digest("base64url")}`,
      "content swapped": `${head}.${body}.${valid.split(".")[2]}`,
      garbage: "abc",
    };
    for (const [what, token] of Object.entries(bad)) {
      expect((await profile(`Bearer ${token}`)).statusCode, what).toBe(401);
    }
    expect((await profile(`Basic ${valid}`)).statusCode).toBe(401);
    expect((await profile(`Bearer ${valid}`)).statusCode).toBe(200);
  });

  it("refuses a program's own token: it has no person behind it", async () => {
    const robot = await s.person({ sub: "abc@clients", claims: { gty: "client-credentials" } });
    expect(await robot.call("GET", "/v1/users/me")).toMatchObject({ status: 403, body: { code: "NOT_A_PERSON" } });
  });

  it("answers 503, not 401, when the signing keys can't be fetched, and recovers", async () => {
    const token = await s.token("auth0|x");
    const app = await s.build(); // with an empty key cache
    s.provider.down = true;
    const res = await profile(`Bearer ${token}`, app);
    expect(res.statusCode).toBe(503);
    expect(res.json().code).toBe("IDENTITY_UNAVAILABLE");
    expect((await profile(`Bearer ${token}`)).statusCode).toBe(200); // cached keys still work
    s.provider.down = false;
    expect((await profile(`Bearer ${token}`, app)).statusCode).toBe(200);
    await app.close();
  });

  it("downloads the keys once, not for every request", async () => {
    const app = await s.build();
    const token = await s.token("auth0|x");
    const before = s.provider.downloads;
    await Promise.all(Array.from({ length: 10 }, () => profile(`Bearer ${token}`, app)));
    expect(s.provider.downloads - before).toBe(1);
    await app.close();
  });

  it("reports health without a token", async () => {
    for (const url of ["/health/live", "/health/ready"]) expect((await s.app.inject(url)).statusCode).toBe(200);
  });
});

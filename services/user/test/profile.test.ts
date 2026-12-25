import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { users } from "../src/db/schema.js";
import { EMAIL, startService, type Service } from "./harness.js";

let s: Service;
beforeAll(async () => void (s = await startService()));
afterAll(() => s.stop());

describe("profile", () => {
  it("is created on the first visit and is the same one afterwards", async () => {
    const p = await s.person();
    const first = await p.call("GET", "/v1/users/me");
    expect(first).toMatchObject({ status: 200, body: { displayName: null, status: "active" } });
    expect(Object.keys(first.body).sort()).toEqual(["createdAt", "displayName", "id", "status", "updatedAt"]);
    expect((await p.call("GET", "/v1/users/me")).body).toEqual(first.body);
    expect((await (await s.person()).call("GET", "/v1/users/me")).body.id).not.toBe(first.body.id);
  });

  it("is created once when the first visits come together", async () => {
    const p = await s.person();
    const all = await Promise.all(Array.from({ length: 20 }, () => p.call("GET", "/v1/users/me")));
    expect(new Set(all.map((r) => `${r.status} ${r.body.id}`)).size).toBe(1);
    expect(await s.db.select().from(users).where(eq(users.authSubject, p.sub))).toHaveLength(1);
  });

  it("changes the name, trims it, and can clear it", async () => {
    const p = await s.person();
    const url = "/v1/users/me";
    expect((await p.call("PATCH", url, { displayName: "  Zoë 山田 " })).body.displayName).toBe("Zoë 山田");
    expect((await p.call("GET", url)).body.displayName).toBe("Zoë 山田");
    expect((await p.call("PATCH", url, { displayName: null })).body.displayName).toBeNull();
  });

  it("refuses what a customer may not set", async () => {
    const p = await s.person();
    for (const field of ["status", "id", "email", "authSubject"]) {
      const res = await p.call("PATCH", "/v1/users/me", { displayName: "A", [field]: "active" });
      expect(res).toMatchObject({ status: 422, body: { errors: [{ field, code: "ADDITIONAL_PROPERTIES" }] } });
    }
    expect((await p.call("GET", "/v1/users/me")).body.displayName).toBeNull();
  });

  it("refuses a bad name with one clear error, without repeating it", async () => {
    const p = await s.person();
    for (const [displayName, code] of [["   ", "PATTERN"], ["a\u0000b", "PATTERN"], ["a\nb", "PATTERN"], ["x".repeat(101), "MAX_LENGTH"], [5, "TYPE"]]) {
      const res = await p.call("PATCH", "/v1/users/me", { displayName });
      expect(res.status).toBe(422);
      expect(res.body.errors).toEqual([{ field: "displayName", code, message: expect.any(String) }]);
    }
  });

  it("answers unreadable, oversized and unknown requests as problems", async () => {
    const { token } = await s.person();
    const send = (payload: string, type = "application/json") =>
      s.app.inject({ method: "PATCH", url: "/v1/users/me", payload, headers: { authorization: `Bearer ${token}`, "content-type": type } });
    expect((await send("{")).statusCode).toBe(400);
    expect((await send(JSON.stringify({ displayName: "x".repeat(20_000) }))).statusCode).toBe(413);
    expect((await send("a=b", "application/x-www-form-urlencoded")).statusCode).toBe(415);
    const unknown = await s.app.inject("/v1/nothing");
    expect(unknown.statusCode).toBe(404);
    expect(unknown.headers["content-type"]).toContain("application/problem+json");
  });

  it("keeps a copy of a verified email and follows changes", async () => {
    const sub = `auth0|${randomUUID()}`;
    const stored = async () => (await s.db.select().from(users).where(eq(users.authSubject, sub)))[0]!.email;
    const visit = async (claims: object) => (await s.person({ sub, claims: { ...claims } })).call("GET", "/v1/users/me");
    await visit({ [EMAIL]: "old@example.com" });
    expect(await stored()).toBe("old@example.com");
    await visit({ [EMAIL]: "new@example.com" });
    expect(await stored()).toBe("new@example.com");
    await visit({}); // a token without the claim doesn't erase it
    expect(await stored()).toBe("new@example.com");
  });

  it("carries a caller's request ID, unless it isn't harmless", async () => {
    const get = (id: string) => s.app.inject({ url: "/health/live", headers: { "x-request-id": id } });
    expect((await get("web-12345678")).headers["x-request-id"]).toBe("web-12345678");
    expect((await get('x" injected')).headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });
});

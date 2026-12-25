import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { statusChanges } from "../src/db/schema.js";
import { EMAIL, home, startService, type Service } from "./harness.js";

let s: Service;
beforeAll(async () => void (s = await startService()));
afterAll(() => s.stop());

const staff = (...permissions: string[]) => s.person({ claims: { permissions } });
/** A customer who has visited once. */
async function customer(email?: string) {
  const p = await s.person({ claims: { ...(email && { [EMAIL]: email }) } });
  return { ...p, id: (await p.call("GET", "/v1/users/me")).body.id as string };
}
const status = (id: string) => `/v1/admin/users/${id}/status`;

describe("administration", () => {
  it("needs the exact permission", async () => {
    const { id } = await customer();
    const suspend = { status: "suspended", reason: "test" };
    const [nobody, reader, writer] = [await staff(), await staff("users:read"), await staff("users:write")];
    for (const [who, read, write] of [[nobody, 403, 403], [reader, 200, 403], [writer, 403, 200]] as const) {
      expect((await who.call("GET", "/v1/admin/users")).status).toBe(read);
      expect((await who.call("PATCH", status(id), suspend)).status).toBe(write);
    }
    const odd = await s.person({ claims: { permissions: "users:read users:write" } }); // not a list
    expect((await odd.call("GET", "/v1/admin/users")).status).toBe(403);
  });

  it("finds people by the start of their email, page by page", async () => {
    const tag = randomUUID().slice(0, 8);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.unshift((await customer(`${tag}-${i}@Example.com`)).id);
    const reader = await staff("users:read");
    const found: string[] = [];
    let cursor: string | null = "";
    for (let pages = 0; cursor !== null; pages++) {
      expect(pages).toBeLessThan(3);
      const res = await reader.call("GET", `/v1/admin/users?q=${tag.toUpperCase()}&limit=2${cursor && `&cursor=${cursor}`}`);
      found.push(...res.body.items.map((u: { id: string }) => u.id));
      cursor = res.body.page.nextCursor;
    }
    expect(found).toEqual(ids);
    expect((await reader.call("GET", "/v1/admin/users?q=%25")).body.items).toEqual([]); // % is only a character
  });

  it("refuses unknown filters and silly limits", async () => {
    const reader = await staff("users:read");
    for (const query of ["limit=0", "limit=101", "limit=x", "cursor=x", "sort=email", "q="]) {
      expect((await reader.call("GET", `/v1/admin/users?${query}`)).status, query).toBe(400);
    }
  });

  it("suspends and restores, and records who did it and why", async () => {
    const [c, writer] = [await customer(), await staff("users:write")];
    const change = { status: "suspended", reason: "chargebacks" };
    expect((await writer.call("PATCH", status(c.id), change)).body).toMatchObject({ id: c.id, status: "suspended" });
    await writer.call("PATCH", status(c.id), change); // repeated: no second record

    for (const [method, url, body] of [
      ["GET", "/v1/users/me"], ["PATCH", "/v1/users/me", { displayName: "x" }],
      ["GET", "/v1/users/me/addresses"], ["POST", "/v1/users/me/addresses", home],
    ] as const) {
      expect(await c.call(method, url, body)).toMatchObject({ status: 403, body: { code: "ACCOUNT_SUSPENDED" } });
    }

    await writer.call("PATCH", status(c.id), { status: "active", reason: "resolved" });
    expect((await c.call("GET", "/v1/users/me")).status).toBe(200);
    const history = await s.db.select().from(statusChanges).where(eq(statusChanges.userId, c.id)).orderBy(statusChanges.changedAt);
    expect(history.map((h) => [h.status, h.reason, h.changedBy])).toEqual([
      ["suspended", "chargebacks", writer.sub],
      ["active", "resolved", writer.sub],
    ]);
  });

  it("stops a suspended admin, and nobody can suspend themselves", async () => {
    const [first, second] = [await staff("users:write", "users:read"), await staff("users:write", "users:read")];
    const id = async (p: typeof first) => (await p.call("GET", "/v1/users/me")).body.id as string;
    const off = { status: "suspended", reason: "left the company" };
    expect((await first.call("PATCH", status(await id(first)), off)).body.code).toBe("OWN_ACCOUNT");
    await first.call("PATCH", status(await id(second)), off);
    expect((await second.call("GET", "/v1/admin/users")).body.code).toBe("ACCOUNT_SUSPENDED");
  });

  it("answers 404 for an unknown user and needs a reason", async () => {
    const writer = await staff("users:write");
    expect((await writer.call("PATCH", status(randomUUID()), { status: "active", reason: "x" })).status).toBe(404);
    expect((await writer.call("PATCH", status(randomUUID()), { status: "suspended" })).status).toBe(422);
  });
});

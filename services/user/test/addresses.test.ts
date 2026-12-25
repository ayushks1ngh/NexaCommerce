import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_ADDRESSES } from "../src/addresses.js";
import { home, startService, type Service } from "./harness.js";

let s: Service;
beforeAll(async () => void (s = await startService()));
afterAll(() => s.stop());

const URL = "/v1/users/me/addresses";
type Person = Awaited<ReturnType<Service["person"]>>;
const add = async (p: Person, fields: object = {}) => (await p.call("POST", URL, { ...home, ...fields })).body;
const list = async (p: Person) => (await p.call("GET", URL)).body.items as { id: string; isDefault: boolean; line1: string }[];
const defaults = async (p: Person) => (await list(p)).filter((a) => a.isDefault).map((a) => a.id);

describe("addresses", () => {
  it("adds, reads, changes and deletes one", async () => {
    const p = await s.person();
    expect(await list(p)).toEqual([]);
    const added = await p.call("POST", URL, { ...home, line1: " 1 Main Street " });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ ...home, line2: null, isDefault: true });
    expect(added.body).not.toHaveProperty("userId");
    const url = added.headers.location as string;
    expect((await p.call("GET", url)).body).toEqual(added.body);
    const changed = await p.call("PATCH", url, { city: "Chicago", region: null });
    expect(changed.body).toMatchObject({ city: "Chicago", region: null, line1: "1 Main Street", isDefault: true });
    expect((await p.call("DELETE", url)).status).toBe(204);
    expect((await p.call("GET", url)).status).toBe(404);
    expect((await p.call("DELETE", url)).status).toBe(404);
  });

  it("keeps exactly one default", async () => {
    const p = await s.person();
    const a = await add(p);
    const b = await add(p);
    expect(await defaults(p)).toEqual([a.id]);
    const c = await add(p, { isDefault: true });
    expect(await defaults(p)).toEqual([c.id]);
    await p.call("PATCH", `${URL}/${a.id}`, { isDefault: true });
    expect((await list(p)).map((x) => x.id)).toEqual([a.id, c.id, b.id]); // default first, then newest
    await p.call("DELETE", `${URL}/${b.id}`);
    expect(await defaults(p)).toEqual([a.id]);
    await p.call("DELETE", `${URL}/${a.id}`);
    expect(await defaults(p)).toEqual([c.id]);
    expect((await p.call("PATCH", `${URL}/${c.id}`, { isDefault: false })).status).toBe(422);
  });

  it("keeps the rules when requests come together", async () => {
    const p = await s.person();
    const added = await Promise.all(Array.from({ length: MAX_ADDRESSES + 5 }, () => p.call("POST", URL, { ...home, isDefault: true })));
    expect(added.filter((r) => r.status === 201)).toHaveLength(MAX_ADDRESSES);
    expect(added.filter((r) => r.body.code === "ADDRESS_LIMIT" && r.status === 409)).toHaveLength(5);
    expect(await defaults(p)).toHaveLength(1);
    const all = await list(p);
    const mixed = await Promise.all(
      all.map((a, i) => (i % 2 ? p.call("DELETE", `${URL}/${a.id}`) : p.call("PATCH", `${URL}/${a.id}`, { isDefault: true }))),
    );
    expect(mixed.every((r) => r.status < 300)).toBe(true);
    expect(await list(p)).toHaveLength(MAX_ADDRESSES / 2);
    expect(await defaults(p)).toHaveLength(1);
  });

  it("hides one person's address from everybody else", async () => {
    const [owner, other] = [await s.person(), await s.person()];
    const mine = await add(owner);
    const theirs = await add(other);
    const missing = await other.call("GET", `${URL}/${randomUUID()}`);
    for (const [method, body] of [["GET"], ["PATCH", { city: "X", isDefault: true }], ["DELETE"]] as const) {
      const res = await other.call(method, `${URL}/${mine.id}`, body);
      // The same answer as for an address that doesn't exist.
      expect({ ...res.body, traceId: 0 }).toEqual({ ...missing.body, traceId: 0 });
    }
    expect(await list(owner)).toEqual([mine]);
    expect(await defaults(other)).toEqual([theirs.id]); // the failed change took nothing away
  });

  it("names every invalid field", async () => {
    const p = await s.person();
    const bad = await p.call("POST", URL, { ...home, recipientName: undefined, line1: " ", countryCode: "us", userId: "x" });
    expect(bad.status).toBe(422);
    const errors = bad.body.errors as { field: string }[];
    expect(errors.map((e) => e.field).sort()).toEqual(["countryCode", "line1", "recipientName", "userId"]);
    const a = await add(p);
    expect((await p.call("PATCH", `${URL}/${a.id}`, {})).status).toBe(422);
    expect((await p.call("PATCH", `${URL}/${a.id}`, { city: null })).status).toBe(422);
    expect((await p.call("GET", `${URL}/not-an-id`)).status).toBe(400);
  });

  it("stores hostile text as text", async () => {
    const p = await s.person();
    const line1 = "'); drop table users; -- <script>";
    expect((await add(p, { line1 })).line1).toBe(line1);
    expect(await list(p)).toHaveLength(1);
  });
});

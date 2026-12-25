import { readFileSync } from "node:fs";
import { contractOf, loadConfig, runMigrations } from "@nexacommerce/service-kit";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { connect } from "../src/db/client.js";
import { MIGRATIONS } from "../src/db/migrate.js";
import { APP_URL, EMAIL, home, OWNER_URL, startService, type Service } from "./harness.js";

let s: Service;
beforeAll(async () => void (s = await startService()));
afterAll(() => s.stop());

describe("operations", () => {
  it("keeps personal data and tokens out of the log, also when the database fails", async () => {
    const secret = "Sensitive Name";
    const p = await s.person({ claims: { [EMAIL]: "private@example.com", permissions: ["users:read"] } });
    await p.call("PATCH", "/v1/users/me", { displayName: secret });
    await p.call("POST", "/v1/users/me/addresses", { ...home, recipientName: secret });
    await p.call("GET", "/v1/admin/users?q=private@example.com");
    const owner = postgres(OWNER_URL, { max: 1 });
    await owner`alter table addresses add constraint broken check (line1 <> 'Secret Lane 5')`;
    const failed = await p.call("POST", "/v1/users/me/addresses", { ...home, recipientName: secret, line1: "Secret Lane 5" });
    await owner`alter table addresses drop constraint broken`;
    await owner.end();

    expect(failed).toMatchObject({ status: 500, body: { code: "INTERNAL_ERROR" } });
    expect(JSON.stringify(failed.body)).not.toMatch(/broken|constraint|Secret/);
    const log = s.log.join("");
    expect(log).toContain('"constraint":"broken"'); // still enough to find the fault
    expect(log).toContain(failed.body.traceId);
    expect(log).toContain('"route":"/v1/admin/users"');
    for (const text of [secret, "Secret Lane", "Main Street", "private@", p.token, p.sub]) expect(log).not.toContain(text);
  });

  it("isn't ready without its database, but is alive", async () => {
    const { db, close } = connect("postgres://user_app:x@127.0.0.1:1/none");
    const app = await buildApp({ db, issuer: s.issuer, audience: "x", keys: undefined as never });
    expect((await app.inject("/health/ready")).statusCode).toBe(503);
    expect((await app.inject("/health/live")).statusCode).toBe(200);
    await app.close();
    await close();
  });

  it("runs with an account that can't change tables or reach another database", async () => {
    const app = postgres(APP_URL, { max: 1 });
    await expect(app`drop table users`).rejects.toThrow(/must be owner/);
    await expect(app`create table x (id int)`).rejects.toThrow(/permission denied/);
    await app.end();
    const elsewhere = postgres(APP_URL.replace("user_service_test", "postgres"), { max: 1 });
    await expect(elsewhere`select * from pg_authid`).rejects.toThrow(/permission denied/);
    await elsewhere.end();
  });

  it("can repeat its migrations", async () => {
    await expect(runMigrations(OWNER_URL, MIGRATIONS)).resolves.toBeUndefined();
  });

  it("matches the published contract", async () => {
    const file = JSON.parse(readFileSync(new URL("../openapi.json", import.meta.url), "utf8"));
    expect(await contractOf(s.app), "run `npm run openapi`").toEqual(file);
  });

  it("names missing or malformed settings at startup", () => {
    const env = { DATABASE_URL: "postgres://x", AUTH0_DOMAIN: "tenant.eu.auth0.com", AUTH0_AUDIENCE: "api" };
    expect(loadConfig(4001, env)).toMatchObject({ issuer: "https://tenant.eu.auth0.com/", port: 4001, host: "127.0.0.1" });
    expect(() => loadConfig(4001, { ...env, DATABASE_URL: " ", AUTH0_AUDIENCE: undefined })).toThrow("DATABASE_URL, AUTH0_AUDIENCE");
    expect(() => loadConfig(4001, { ...env, AUTH0_DOMAIN: "https://tenant.auth0.com" })).toThrow("AUTH0_DOMAIN");
    expect(() => loadConfig(4001, { ...env, PORT: "abc" })).toThrow("PORT");
  });
});

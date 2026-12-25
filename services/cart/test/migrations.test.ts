import { readdirSync } from "node:fs";
import { runMigrations } from "@nexacommerce/service-kit";
import { testDatabase } from "@nexacommerce/service-kit/testing";
import postgres from "postgres";
import { expect, it } from "vitest";
import { MIGRATIONS } from "../src/db/migrate.js";

it("can be started by several deployments at once, on an empty database", async () => {
  const { owner } = testDatabase("cart");
  const sql = postgres(owner, { max: 1, onnotice: () => {} });
  await sql`drop table if exists cart_items, carts`;
  await sql`drop schema if exists drizzle cascade`;
  await Promise.all(Array.from({ length: 5 }, () => runMigrations(owner, MIGRATIONS)));
  const [{ applied }] = (await sql`select count(*)::int as applied from drizzle.__drizzle_migrations`) as unknown as [{ applied: number }];
  await sql.end();
  expect(applied).toBe(readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).length);
});

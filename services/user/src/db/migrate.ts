import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { required } from "../config.js";

const migrationsFolder = fileURLToPath(new URL("../../migrations", import.meta.url));

/** Bring a database up to date. Needs the owner account, which the service itself never has. */
export async function runMigrations(url: string) {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runMigrations(required(process.env, ["MIGRATION_DATABASE_URL"])[0]!);
  console.log("The database is up to date.");
}

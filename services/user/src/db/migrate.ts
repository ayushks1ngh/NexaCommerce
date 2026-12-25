import { fileURLToPath } from "node:url";
import { required, runMigrations } from "@nexacommerce/service-kit";

export const MIGRATIONS = fileURLToPath(new URL("../../migrations", import.meta.url));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runMigrations(required(process.env, ["MIGRATION_DATABASE_URL"])[0]!, MIGRATIONS);
  console.log("The database is up to date.");
}

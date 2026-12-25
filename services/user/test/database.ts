import postgres from "postgres";
import { runMigrations } from "../src/db/migrate.js";

// The tests use the real PostgreSQL from infrastructure/local, through the same
// restricted account as the service. Constraints, locks and permissions are part
// of what is being tested.
const at = (user: string) =>
  `postgres://${user}:local-only@127.0.0.1:${process.env.POSTGRES_PORT ?? 55440}/user_service_test`;
export const APP_URL = at("user_app");
export const OWNER_URL = at("user_owner");

/** Before all tests: empty the test database, then build it from the migrations. */
export default async function setup() {
  const owner = postgres(OWNER_URL, { max: 1, onnotice: () => {}, connect_timeout: 5 });
  try {
    await owner`drop table if exists addresses, status_changes, users`;
    await owner`drop schema if exists drizzle cascade`;
  } catch (error) {
    throw new Error("No test database. Start it with: docker compose -f infrastructure/local/compose.yaml up -d --wait", {
      cause: error,
    });
  } finally {
    await owner.end();
  }
  await runMigrations(OWNER_URL);
}

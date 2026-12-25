import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export function connect<S extends Record<string, unknown>>(name: string, url: string, schema: S) {
  const client = postgres(url, {
    max: 10,
    connect_timeout: 5,
    // A stuck query must not hold a connection for ever.
    connection: { application_name: name, statement_timeout: 5000 },
    onnotice: () => {},
  });
  return { db: drizzle(client, { schema }), close: () => client.end({ timeout: 5 }) };
}

/** Bring a database up to date. Needs the owner account, which the service itself never has. */
export async function runMigrations(url: string, migrationsFolder: string) {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    // Two deployments at once: the second waits, then finds nothing left to do. The
    // lock ends with the connection.
    await client`select pg_advisory_lock(hashtext('migrations'))`;
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

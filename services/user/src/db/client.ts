import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

export function connect(url: string) {
  const client = postgres(url, {
    max: 10,
    connect_timeout: 5,
    // A stuck query must not hold a connection for ever.
    connection: { application_name: "user-service", statement_timeout: 5000 },
    onnotice: () => {},
  });
  return { db: drizzle(client, { schema }), close: () => client.end({ timeout: 5 }) };
}

export type Db = ReturnType<typeof connect>["db"];

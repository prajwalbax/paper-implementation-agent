import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getServerConfig } from "../config";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

// One pool per server process; survives Next dev hot reloads.
const g = globalThis as unknown as { __snapDb?: DB };

export function getDb(): DB {
  if (!g.__snapDb) {
    const client = postgres(getServerConfig().DATABASE_URL, { max: 5, prepare: false });
    g.__snapDb = drizzle(client, { schema });
  }
  return g.__snapDb;
}

export { schema };

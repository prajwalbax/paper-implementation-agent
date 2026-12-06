import { defineConfig } from "drizzle-kit";

// Node's built-in .env loader (drizzle-kit bundles this file as CJS, so avoid ESM-only helpers).
try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local: fall back to the environment / default below
}

export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://snap:snap@localhost:5433/snap2sheet" },
});

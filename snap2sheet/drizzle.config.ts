import nextEnv from "@next/env";

const { loadEnvConfig } = nextEnv;
import { defineConfig } from "drizzle-kit";

loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://snap:snap@localhost:5433/snap2sheet" },
});

import "server-only";
import { z } from "zod";

// Adapted from shortsman/lib/config.ts: one schema over process.env, parsed lazily so `next build`
// works without secrets, and errors name the bad fields but never their values.
const int = (fallback: number) => z.coerce.number().int().positive().default(fallback);
const num = (fallback: number) => z.coerce.number().positive().default(fallback);

const schema = z.object({
  DATABASE_URL: z.string().default("postgres://snap:snap@localhost:5433/snap2sheet"),
  EXTRACT_MODEL: z.string().default("claude-opus-5-5"),
  EXTRACT_EFFORT: z.enum(["low", "medium", "high", "xhigh", "max"]).default("low"),
  EXTRACT_TIMEOUT_MS: int(60_000),
  // Fixture extractor for local dev and e2e. Never in a real production deploy.
  EXTRACT_MOCK: z
    .enum(["0", "1"])
    .default("0")
    .transform((v) => v === "1" && (process.env.NODE_ENV !== "production" || process.env.E2E === "1")),
  SESSION_SECRET: z.string().min(16).default("dev-only-insecure-session-secret"),
  IMAGE_DIR: z.string().default("./data/images"),
  IMAGE_RETENTION_HOURS: int(24),
  MAX_UPLOAD_MB: int(10),
  UPLOADS_PER_DAY_ANON: int(5),
  UPLOADS_PER_DAY_USER: int(50),
  MONTHLY_SPEND_CAP_USD: num(50),
  PRICE_INPUT_PER_MTOK: num(4),
  PRICE_OUTPUT_PER_MTOK: num(20),
  CRON_SECRET: z.string().optional(),
});

export type ServerConfig = z.infer<typeof schema>;

export function parseServerConfig(env: Record<string, string | undefined>): ServerConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server config: ${fields}`);
  }
  const cfg = result.data;
  if (process.env.NODE_ENV === "production" && process.env.E2E !== "1" && cfg.SESSION_SECRET.startsWith("dev-only")) {
    throw new Error("Invalid server config: SESSION_SECRET");
  }
  return cfg;
}

let cached: ServerConfig | undefined;

export function getServerConfig(): ServerConfig {
  cached ??= parseServerConfig(process.env);
  return cached;
}

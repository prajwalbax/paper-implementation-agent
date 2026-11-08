import "server-only";
import { z } from "zod";
import { MAX_INPUT_CHARS, MIN_INPUT_WORDS } from "./presets";

// All tunables come from env so model IDs and quotas can change without a deploy of new code.
const int = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const schema = z.object({
  // Checked by the provider, so GROQ_MOCK=1 works without a key.
  GROQ_API_KEY: z.string().default(""),
  GROQ_MODELS: z
    .string()
    .default("openai/gpt-oss-120b,openai/gpt-oss-20b")
    .transform((s) => s.split(",").map((m) => m.trim()).filter(Boolean))
    .pipe(z.array(z.string()).min(1)),
  GROQ_TIMEOUT_MS: int(10_000),
  DAILY_TOKEN_BUDGET_PER_MODEL: int(180_000),
  TPM_BUDGET_PER_MODEL: int(7_000),
  RATE_LIMIT_PER_MIN: int(5),
  RATE_LIMIT_PER_DAY: int(30),
  MAX_INPUT_CHARS: int(MAX_INPUT_CHARS),
  MIN_INPUT_WORDS: int(MIN_INPUT_WORDS),
  // Local development only: fake provider so the UI works without a Groq key.
  GROQ_MOCK: z
    .enum(["0", "1"])
    .default("0")
    .transform((v) => v === "1" && process.env.NODE_ENV !== "production"),
  UPSTASH_REDIS_REST_URL: z.string().url().optional().or(z.literal("")),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  IP_HASH_SALT: z.string().optional(),
});

export type ServerConfig = z.infer<typeof schema>;

/** Throws naming the bad fields (never their values, which may be secrets). */
export function parseServerConfig(env: Record<string, string | undefined>): ServerConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server config: ${fields}`);
  }
  return result.data;
}

let cached: ServerConfig | undefined;

// Parsed lazily so `next build` works without secrets; throws on first use if misconfigured.
export function getServerConfig(): ServerConfig {
  cached ??= parseServerConfig(process.env);
  return cached;
}

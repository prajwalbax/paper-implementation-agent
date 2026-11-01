import "server-only";
import { z } from "zod";

// All tunables come from env so model IDs and quotas can change without a deploy of new code.
const int = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const schema = z.object({
  GROQ_API_KEY: z.string().min(1, "GROQ_API_KEY is not set"),
  GROQ_MODELS: z
    .string()
    .default("openai/gpt-oss-20b,openai/gpt-oss-120b")
    .transform((s) => s.split(",").map((m) => m.trim()).filter(Boolean))
    .pipe(z.array(z.string()).min(1)),
  GROQ_TIMEOUT_MS: int(10_000),
  DAILY_TOKEN_BUDGET_PER_MODEL: int(180_000),
  TPM_BUDGET_PER_MODEL: int(7_000),
  RATE_LIMIT_PER_MIN: int(5),
  RATE_LIMIT_PER_DAY: int(30),
  MAX_INPUT_CHARS: int(6_000),
  MIN_INPUT_WORDS: int(15),
  UPSTASH_REDIS_REST_URL: z.string().url().optional().or(z.literal("")),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
  IP_HASH_SALT: z.string().optional(),
});

export type ServerConfig = z.infer<typeof schema>;

let cached: ServerConfig | undefined;

// Parsed lazily so `next build` works without secrets; throws on first use if misconfigured.
export function getServerConfig(): ServerConfig {
  if (!cached) {
    const result = schema.safeParse(process.env);
    if (!result.success) {
      const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Invalid server config: ${fields}`);
    }
    cached = result.data;
  }
  return cached;
}

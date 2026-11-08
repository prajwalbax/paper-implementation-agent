import { afterEach, describe, expect, it, vi } from "vitest";
import { parseServerConfig } from "@/lib/config";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parseServerConfig", () => {
  it("fills in defaults from an empty env", () => {
    const c = parseServerConfig({});
    expect(c).toMatchObject({
      GROQ_API_KEY: "",
      GROQ_MODELS: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
      GROQ_TIMEOUT_MS: 10_000,
      DAILY_TOKEN_BUDGET_PER_MODEL: 180_000,
      TPM_BUDGET_PER_MODEL: 7_000,
      RATE_LIMIT_PER_MIN: 5,
      RATE_LIMIT_PER_DAY: 30,
      MAX_INPUT_CHARS: 6000,
      MIN_INPUT_WORDS: 15,
      GROQ_MOCK: false,
    });
  });

  it("parses the model list, trimming blanks", () => {
    expect(parseServerConfig({ GROQ_MODELS: " a , b ,, " }).GROQ_MODELS).toEqual(["a", "b"]);
  });

  it("coerces numeric settings", () => {
    expect(parseServerConfig({ RATE_LIMIT_PER_MIN: "12" }).RATE_LIMIT_PER_MIN).toBe(12);
  });

  it.each([
    ["RATE_LIMIT_PER_MIN", "abc"],
    ["RATE_LIMIT_PER_MIN", "0"],
    ["GROQ_TIMEOUT_MS", "-5"],
    ["GROQ_MOCK", "yes"],
    ["UPSTASH_REDIS_REST_URL", "not a url"],
  ])("rejects %s=%s, naming the field", (key, value) => {
    expect(() => parseServerConfig({ [key]: value })).toThrow(key);
  });

  it("never puts a secret value in the error message", () => {
    const secret = "gsk_should_not_leak";
    expect(() => parseServerConfig({ GROQ_API_KEY: secret, RATE_LIMIT_PER_MIN: "x" })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(secret) }),
    );
  });

  it("enables mock mode only outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(parseServerConfig({ GROQ_MOCK: "1" }).GROQ_MOCK).toBe(true);
    vi.stubEnv("NODE_ENV", "production");
    expect(parseServerConfig({ GROQ_MOCK: "1" }).GROQ_MOCK).toBe(false);
  });
});

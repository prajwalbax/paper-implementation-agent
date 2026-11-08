import { afterEach, describe, expect, it, vi } from "vitest";

// getServerConfig caches per module instance, so each case loads a fresh copy.
async function loadWith(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import("@/lib/provider");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getProvider", () => {
  it("fails with CONFIG when no key is set and mock mode is off", async () => {
    const { getProvider, ShortenError } = await loadWith({ GROQ_API_KEY: "", GROQ_MOCK: "0" });
    expect(() => getProvider()).toThrow(ShortenError);
    expect(() => getProvider()).toThrow(expect.objectContaining({ code: "CONFIG" }));
  });

  it("returns the Groq provider when a key is set", async () => {
    const { getProvider } = await loadWith({ GROQ_API_KEY: "test-key", GROQ_MOCK: "0" });
    const { GroqProvider } = await import("@/lib/provider/groq");
    expect(getProvider()).toBeInstanceOf(GroqProvider);
  });

  describe("mock mode", () => {
    const text = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen";

    it("keeps the first N words without calling Groq", async () => {
      const { getProvider } = await loadWith({ GROQ_MOCK: "1", NODE_ENV: "development" });
      const result = await getProvider().shorten({ text, level: "s", ceiling: 10, temperature: 0.3 });
      expect(result).toMatchObject({ text: "one two three four five…", model: "mock" });
    });

    it.each([
      ["quota", "QUOTA", 8 * 3600],
      ["busy", "QUOTA", 12],
      ["fail", "PROVIDER", undefined],
    ])("[mock:%s] raises %s", async (hook, code, retryAfter) => {
      const { getProvider } = await loadWith({ GROQ_MOCK: "1", NODE_ENV: "development" });
      await expect(
        getProvider().shorten({ text: `${text} [mock:${hook}]`, level: "s", ceiling: 10, temperature: 0.3 }),
      ).rejects.toMatchObject({ code, retryAfter });
    });

    it("is ignored in production", async () => {
      const { getProvider } = await loadWith({ GROQ_MOCK: "1", NODE_ENV: "production", GROQ_API_KEY: "" });
      expect(() => getProvider()).toThrow(expect.objectContaining({ code: "CONFIG" }));
    });
  });
});

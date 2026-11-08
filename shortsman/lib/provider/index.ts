import "server-only";
import { getServerConfig } from "../config";
import { GroqProvider } from "./groq";
import { ShortenError, type ShortenProvider } from "./types";

// Local-only stand-in: keeps the first N words, so the UI can be exercised without a key.
// Put "[mock:quota]", "[mock:busy]", "[mock:fail]" or "[mock:slow]" in the text to preview those states.
const mockProvider: ShortenProvider = {
  async shorten({ text, ceiling }) {
    const hook = text.match(/\[mock:(quota|busy|fail|slow)\]/)?.[1];
    await new Promise((r) => setTimeout(r, hook === "slow" ? 4000 : 600));
    if (hook === "quota") throw new ShortenError("QUOTA", "mock: daily quota", 8 * 3600);
    if (hook === "busy") throw new ShortenError("QUOTA", "mock: busy", 12);
    if (hook === "fail") throw new ShortenError("PROVIDER", "mock: provider failure");
    const out = text.split(/\s+/).slice(0, Math.ceil(ceiling / 2)).join(" ");
    return { text: `${out}…`, model: "mock", usage: { inputTokens: 0, outputTokens: 0 } };
  },
};

/** `models` narrows the configured list, e.g. to those with token budget left. */
export function getProvider(models?: string[]): ShortenProvider {
  const config = getServerConfig();
  if (config.GROQ_MOCK) return mockProvider;
  if (!config.GROQ_API_KEY) {
    throw new ShortenError("CONFIG", "GROQ_API_KEY is not set.");
  }
  return new GroqProvider({
    apiKey: config.GROQ_API_KEY,
    models: models ?? config.GROQ_MODELS,
    timeoutMs: config.GROQ_TIMEOUT_MS,
  });
}

export { ShortenError } from "./types";

import "server-only";
import { getServerConfig } from "../config";
import { createExtractor } from "./factory";
import { MockExtractor } from "./mock";
import type { ExtractResult, Extractor } from "./types";

export * from "./types";

let cached: Extractor | undefined;

export function getExtractor(): Extractor {
  if (cached) return cached;
  const cfg = getServerConfig();
  cached = cfg.EXTRACT_MOCK
    ? new MockExtractor()
    : createExtractor({
        provider: cfg.EXTRACT_PROVIDER,
        model: cfg.EXTRACT_MODEL,
        effort: cfg.EXTRACT_EFFORT,
        timeoutMs: cfg.EXTRACT_TIMEOUT_MS,
        openrouterApiKey: cfg.OPENROUTER_API_KEY,
        openrouterFallbackModels: cfg.OPENROUTER_FALLBACK_MODELS,
      }).extractor;
  return cached;
}

/**
 * Cost in micro-dollars (1e-6 USD). Uses the provider's reported cost when there is one
 * (OpenRouter; $0 on free models), else tokens × configured price per million tokens.
 */
export function estimateCostMicros(result: Pick<ExtractResult, "usage" | "costMicros">): number {
  if (result.costMicros != null) return result.costMicros;
  const cfg = getServerConfig();
  return Math.round(result.usage.inputTokens * cfg.PRICE_INPUT_PER_MTOK + result.usage.outputTokens * cfg.PRICE_OUTPUT_PER_MTOK);
}

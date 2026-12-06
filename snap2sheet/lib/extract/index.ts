import "server-only";
import { getServerConfig } from "../config";
import { ClaudeExtractor } from "./claude";
import { MockExtractor } from "./mock";
import type { Extractor } from "./types";

export * from "./types";

let cached: Extractor | undefined;

export function getExtractor(): Extractor {
  if (cached) return cached;
  const cfg = getServerConfig();
  cached = cfg.EXTRACT_MOCK
    ? new MockExtractor()
    : new ClaudeExtractor({ model: cfg.EXTRACT_MODEL, effort: cfg.EXTRACT_EFFORT, timeoutMs: cfg.EXTRACT_TIMEOUT_MS });
  return cached;
}

/** Cost in micro-dollars (1e-6 USD). With prices per million tokens, tokens × price is exactly that. */
export function estimateCostMicros(usage: { inputTokens: number; outputTokens: number }): number {
  const cfg = getServerConfig();
  return Math.round(usage.inputTokens * cfg.PRICE_INPUT_PER_MTOK + usage.outputTokens * cfg.PRICE_OUTPUT_PER_MTOK);
}

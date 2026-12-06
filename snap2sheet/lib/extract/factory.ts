import { ClaudeExtractor } from "./claude";
import { OPENROUTER_DEFAULT_MODEL, OpenRouterExtractor } from "./openrouter";
import type { Extractor } from "./types";

export type Provider = "openrouter" | "anthropic";
export const DEFAULT_MODELS: Record<Provider, string> = {
  openrouter: OPENROUTER_DEFAULT_MODEL,
  anthropic: "claude-opus-5-5",
};

export interface ExtractorSettings {
  provider: Provider;
  model?: string;
  effort: string;
  timeoutMs: number;
  openrouterApiKey?: string;
  openrouterFallbackModels?: string[];
}

/** Shared by the app (via getExtractor) and the eval runner, so both build the same thing. */
export function createExtractor(s: ExtractorSettings): { extractor: Extractor; model: string } {
  const model = s.model ?? DEFAULT_MODELS[s.provider];
  if (s.provider === "anthropic") {
    return {
      extractor: new ClaudeExtractor({ model, effort: s.effort as "low", timeoutMs: s.timeoutMs }),
      model,
    };
  }
  return {
    extractor: new OpenRouterExtractor({
      apiKey: s.openrouterApiKey,
      model,
      fallbackModels: s.openrouterFallbackModels,
      effort: s.effort,
      timeoutMs: s.timeoutMs,
    }),
    model,
  };
}

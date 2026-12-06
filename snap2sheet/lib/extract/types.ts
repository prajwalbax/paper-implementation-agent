import type { Extraction } from "../schema";

export type ExtractErrorCode = "REFUSED" | "TRUNCATED" | "INVALID_OUTPUT" | "RATE_LIMITED" | "PROVIDER" | "CONFIG";

export class ExtractError extends Error {
  constructor(
    public code: ExtractErrorCode,
    message: string,
    public retryable = false,
  ) {
    super(message);
    this.name = "ExtractError";
  }
}

export interface ExtractUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ExtractResult {
  extraction: Extraction;
  model: string;
  promptVersion: string;
  usage: ExtractUsage;
  /** Exact cost when the provider reports it (OpenRouter does), in micro-dollars. */
  costMicros?: number;
}

export interface ExtractImage {
  data: Buffer;
  mediaType: "image/jpeg" | "image/png" | "image/webp";
}

export interface Extractor {
  extract(image: ExtractImage, opts?: { model?: string; effort?: string }): Promise<ExtractResult>;
}

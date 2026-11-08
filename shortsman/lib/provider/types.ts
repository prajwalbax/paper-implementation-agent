import type { PresetId, ShortenErrorCode } from "../presets";

export type ShortenInput = {
  text: string;
  level: PresetId;
  /** Most words the answer may use (scaled to the input; see wordCeiling). */
  ceiling: number;
  temperature: number;
  strict?: boolean;
};

export type ShortenResult = {
  text: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
};

export interface ShortenProvider {
  shorten(input: ShortenInput): Promise<ShortenResult>;
}

export class ShortenError extends Error {
  constructor(
    public code: ShortenErrorCode,
    message: string,
    public retryAfter?: number,
    /** Transient failure (5xx, network, timeout) worth one more try. */
    public retryable = false,
  ) {
    super(message);
    this.name = "ShortenError";
  }
}

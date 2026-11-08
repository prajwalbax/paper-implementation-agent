// Shared by client and server.
// Sized like shorts: S is the shortest answer, L the roomiest.
export const PRESETS = [
  { id: "s", label: "S", name: "Small", words: 5 },
  { id: "m", label: "M", name: "Medium", words: 15 },
  { id: "l", label: "L", name: "Large", words: 30 },
] as const;

export type PresetId = (typeof PRESETS)[number]["id"];

export const DEFAULT_PRESET: PresetId = "m";

export const PRESET_IDS = PRESETS.map((p) => p.id) as [PresetId, ...PresetId[]];

export function presetWords(id: PresetId): number {
  return PRESETS.find((p) => p.id === id)!.words;
}

// Client-side defaults; the server enforces its own (env-configurable) limits too.
export const MAX_INPUT_CHARS = 6000;
export const MIN_INPUT_WORDS = 15;

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export type ShortenErrorCode = "INVALID" | "RATE_LIMITED" | "QUOTA" | "PROVIDER" | "CONFIG";

export type ShortenResponse =
  | { ok: true; output: string; inWords: number; outWords: number; unchanged?: boolean }
  | { ok: false; code: ShortenErrorCode; message: string; retryAfter?: number };

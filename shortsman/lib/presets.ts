// Shared by client and server.
// Sized like shorts: S is the tightest answer, L the roomiest. There are no word targets:
// each level asks for the fewest words that keep everything that level keeps. `ratio` and
// `floor` only set a ceiling (a fraction of the input), so length scales with the content.
export const PRESETS = [
  { id: "s", label: "S", name: "Small", blurb: "just the essentials", ratio: 0.25, floor: 8 },
  { id: "m", label: "M", name: "Medium", blurb: "plus key details", ratio: 0.4, floor: 15 },
  { id: "l", label: "L", name: "Large", blurb: "plus useful context", ratio: 0.6, floor: 25 },
] as const;

export type PresetId = (typeof PRESETS)[number]["id"];

export const DEFAULT_PRESET: PresetId = "m";

export const PRESET_IDS = PRESETS.map((p) => p.id) as [PresetId, ...PresetId[]];

export function getPreset(id: PresetId) {
  return PRESETS.find((p) => p.id === id)!;
}

/** Most words an answer at this level may use for an input of `inputWords`. Never more than the input. */
export function wordCeiling(id: PresetId, inputWords: number): number {
  const { ratio, floor } = getPreset(id);
  return Math.min(inputWords, Math.max(floor, Math.ceil(inputWords * ratio)));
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

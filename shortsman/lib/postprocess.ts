import { NOTHING_TO_SHORTEN } from "./prompt";

const PREAMBLE = /^(here(?:'s| is)[^:\n]*:|summary:|shortened(?: version)?:|short version:|tl;?dr:?)\s*/i;
const WRAPPING_QUOTES = /^["'“”‘’`]+|["'“”‘’`]+$/g;

/** Returns the cleaned output, or null when the model reported nothing to shorten. */
export function cleanOutput(raw: string): string | null {
  let out = raw.trim();
  if (out.includes(NOTHING_TO_SHORTEN)) return null;

  out = out.replace(PREAMBLE, "");
  out = out.replace(WRAPPING_QUOTES, "");
  out = out.replace(/^#+\s*/gm, "").replace(/^\s*[-*•]\s+/gm, "");
  out = out.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/`([^`]+)`/g, "$1");
  // Non-breaking/odd hyphens (e.g. "15‑45") paste badly elsewhere.
  out = out.replace(/[‐‑]/g, "-");
  out = out.replace(/\s+/g, " ").trim();

  return out || null;
}

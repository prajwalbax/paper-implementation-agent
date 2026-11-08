"use client";

import type { PresetId } from "./presets";

// Lets page sections (e.g. before/after examples) load text into the shorten tool.
export const PREFILL_EVENT = "shortsman:prefill";

export type PrefillDetail = { text: string; preset?: PresetId };

export function prefillTool(detail: PrefillDetail) {
  window.dispatchEvent(new CustomEvent<PrefillDetail>(PREFILL_EVENT, { detail }));
  document.getElementById("tool")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

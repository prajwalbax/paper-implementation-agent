// Cookieless product analytics via Umami (loaded only when NEXT_PUBLIC_UMAMI_ID is set).
// Events carry coarse buckets and choices only: never the pasted text or the answer.

export const UMAMI_ID = process.env.NEXT_PUBLIC_UMAMI_ID || "";
export const UMAMI_SRC = process.env.NEXT_PUBLIC_UMAMI_SRC || "https://cloud.umami.is/script.js";

type EventValue = string | number | boolean;

export type AnalyticsEvent =
  | { name: "shorten_click"; data: { preset: string; input: string; regenerate: boolean } }
  | { name: "shorten_success"; data: { preset: string; latency: string; unchanged: boolean; returning: boolean } }
  | { name: "shorten_error"; data: { code: string } }
  | { name: "copy_click"; data: { preset: string } }
  | { name: "feedback"; data: { vote: "up" | "down"; preset: string } }
  | { name: "example_try"; data: { example: string } }
  | { name: "share_card"; data: { preset: string } };

declare global {
  interface Window {
    umami?: { track: (name: string, data?: Record<string, EventValue>) => void };
  }
}

/** Fire-and-forget; silently does nothing when analytics isn't loaded or is blocked. */
export function track(event: AnalyticsEvent): void {
  try {
    window.umami?.track(event.name, event.data);
  } catch {}
}

export function inputBucket(words: number): string {
  if (words < 50) return "<50";
  if (words < 150) return "50-149";
  if (words < 400) return "150-399";
  return "400+";
}

export function latencyBucket(ms: number): string {
  if (ms < 1000) return "<1s";
  if (ms < 2000) return "1-2s";
  if (ms < 5000) return "2-5s";
  return "5s+";
}

const RETURNING_KEY = "shortsman:returning";

/** True if this browser has shortened something before (a local flag, not an identifier). */
export function markReturning(): boolean {
  try {
    const returning = localStorage.getItem(RETURNING_KEY) === "1";
    localStorage.setItem(RETURNING_KEY, "1");
    return returning;
  } catch {
    return false;
  }
}

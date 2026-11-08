import { z } from "zod";
import { PRESET_IDS, countWords } from "./presets";

// Strip control characters except tab/newline/carriage return.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeInput(text: string): string {
  return text.replace(CONTROL_CHARS, "").replace(/\r\n?/g, "\n").trim();
}

export function makeRequestSchema(limits: { maxChars: number; minWords: number }) {
  return z.object({
    text: z
      .string()
      .transform(sanitizeInput)
      .refine((t) => t.length > 0, "Paste some text first.")
      .refine((t) => t.length <= limits.maxChars, `Keep it under ${limits.maxChars} characters.`)
      .refine(
        (t) => countWords(t) >= limits.minWords,
        `That's already in shorts. Paste at least ${limits.minWords} words.`,
      ),
    preset: z.enum(PRESET_IDS),
    regenerate: z.boolean().optional().default(false),
  });
}

export type ShortenRequest = z.infer<ReturnType<typeof makeRequestSchema>>;

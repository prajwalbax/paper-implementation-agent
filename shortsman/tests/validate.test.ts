import { describe, expect, it } from "vitest";
import { countWords, DEFAULT_PRESET, PRESETS, presetWords } from "@/lib/presets";
import { makeRequestSchema, sanitizeInput } from "@/lib/validate";

const schema = makeRequestSchema({ maxChars: 100, minWords: 3 });

describe("countWords", () => {
  it.each([
    ["", 0],
    ["   \n\t ", 0],
    ["one", 1],
    ["  one   two\nthree\tfour ", 4],
    ["git reset --soft HEAD~1", 4],
  ])("counts %j as %i", (text, n) => {
    expect(countWords(text)).toBe(n);
  });
});

describe("presets", () => {
  it("maps S/M/L to ~5/15/30 words, defaulting to M", () => {
    expect(PRESETS.map((p) => [p.label, p.words])).toEqual([
      ["S", 5],
      ["M", 15],
      ["L", 30],
    ]);
    expect(presetWords("s")).toBe(5);
    expect(DEFAULT_PRESET).toBe("m");
  });
});

describe("sanitizeInput", () => {
  it("strips control characters but keeps tabs and newlines", () => {
    expect(sanitizeInput("a\u0000b\u0007c\td\ne\u007f")).toBe("abc\td\ne");
  });

  it("normalizes Windows and old-Mac line endings", () => {
    expect(sanitizeInput("a\r\nb\rc")).toBe("a\nb\nc");
  });

  it("trims surrounding whitespace", () => {
    expect(sanitizeInput("  \n hello \n ")).toBe("hello");
  });

  it("keeps unicode and code characters", () => {
    const text = "función → F = ma; List<T> {x: 1} 🩳";
    expect(sanitizeInput(text)).toBe(text);
  });
});

describe("request schema", () => {
  it("accepts a valid request and defaults regenerate to false", () => {
    const r = schema.safeParse({ text: "  one two three  ", preset: "l" });
    expect(r.success && r.data).toEqual({ text: "one two three", preset: "l", regenerate: false });
  });

  it("checks length after sanitizing", () => {
    // 3 words only once control chars are stripped and whitespace trimmed.
    expect(schema.safeParse({ text: "\u0000one two three\u0000", preset: "m" }).success).toBe(true);
    expect(schema.safeParse({ text: "  one two  ", preset: "m" }).success).toBe(false);
  });

  it.each([
    [{ text: "", preset: "m" }, "Paste some text first."],
    [{ text: "one two", preset: "m" }, "already in shorts"],
    [{ text: "word ".repeat(30), preset: "m" }, "under 100 characters"],
    [{ text: "one two three", preset: "xl" }, "Invalid option"],
    [{ text: 42, preset: "m" }, "expected string"],
    [{ preset: "m" }, "expected string"],
    [{ text: "one two three", preset: "m", regenerate: "yes" }, "expected boolean"],
  ])("rejects %j", (input, message) => {
    const r = schema.safeParse(input);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toContain(message);
  });
});

import { describe, expect, it } from "vitest";
import { countWords, DEFAULT_PRESET, PRESETS, wordCeiling } from "@/lib/presets";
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
  it("offers S/M/L levels, defaulting to M", () => {
    expect(PRESETS.map((p) => p.label)).toEqual(["S", "M", "L"]);
    expect(DEFAULT_PRESET).toBe("m");
  });

  it("scales the word ceiling with the input, tighter for smaller sizes", () => {
    expect([wordCeiling("s", 200), wordCeiling("m", 200), wordCeiling("l", 200)]).toEqual([50, 80, 120]);
    expect(wordCeiling("m", 1000)).toBe(400);
  });

  it("uses a floor for short inputs but never exceeds the input", () => {
    expect(wordCeiling("s", 20)).toBe(8);
    expect(wordCeiling("m", 20)).toBe(15);
    expect(wordCeiling("l", 20)).toBe(20);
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

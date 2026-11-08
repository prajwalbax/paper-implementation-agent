import { describe, expect, it } from "vitest";
import { fitText, wrapText } from "@/lib/shareCard";

// Monospace stand-in: every character is 10px wide at size 10 (scales with size).
const measure = (s: string) => s.length * 10;
const measureAt = (s: string, size: number) => s.length * size;

describe("wrapText", () => {
  it("wraps on word boundaries within the width", () => {
    expect(wrapText("one two three four", 90, measure)).toEqual(["one two", "three", "four"]);
  });

  it("keeps a single over-long word on its own line instead of dropping it", () => {
    expect(wrapText("supercalifragilistic ok", 50, measure)).toEqual(["supercalifragilistic", "ok"]);
  });

  it("collapses extra whitespace", () => {
    expect(wrapText("  a   b \n c ", 1000, measure)).toEqual(["a b c"]);
  });
});

describe("fitText", () => {
  // lineHeight 1 keeps the arithmetic simple: a line at size N is N px tall.
  it("uses the largest size whose lines fit the box height", () => {
    // 150×40 box: at 30, "aaaa bbbb" wraps to 2 lines (60px) > 40; at 20, 2 lines (40px) fit.
    expect(fitText("aaaa bbbb", { width: 150, height: 40 }, [30, 20, 10], measureAt, 1)).toEqual({
      size: 20,
      lines: ["aaaa", "bbbb"],
    });
    // A taller box lets the biggest size through.
    expect(fitText("aaaa bbbb", { width: 150, height: 60 }, [30, 20, 10], measureAt, 1).size).toBe(30);
  });

  it("truncates with an ellipsis when even the smallest size overflows", () => {
    const { size, lines } = fitText("a b c d e f", { width: 10, height: 30 }, [10], measureAt, 1);
    expect(size).toBe(10);
    expect(lines).toEqual(["a", "b", "c…"]);
  });
});

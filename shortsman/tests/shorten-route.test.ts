import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShortenError, type ShortenProvider } from "@/lib/provider/types";

const shorten = vi.fn<ShortenProvider["shorten"]>();

vi.mock("@/lib/provider", async () => {
  const types = await import("@/lib/provider/types");
  return { getProvider: () => ({ shorten }), ShortenError: types.ShortenError };
});

const { POST } = await import("@/app/api/shorten/route");

const LONG_TEXT =
  "Recursion is when a function calls itself to solve a smaller version of the same problem. " +
  "Always define a base case, otherwise the function never stops and you get a stack overflow.";

let ipCounter = 0;

function post(body: unknown, contentType = "application/json") {
  return POST(
    new Request("http://localhost/api/shorten", {
      method: "POST",
      // Fresh IP per request so these tests never trip the per-visitor rate limit.
      headers: { "Content-Type": contentType, "x-forwarded-for": `10.1.${Math.floor(ipCounter / 250)}.${ipCounter++ % 250}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

const result = (text: string) => ({ text, model: "primary", usage: { inputTokens: 1, outputTokens: 1 } });

beforeEach(() => {
  shorten.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/shorten", () => {
  it("returns the cleaned output with word counts", async () => {
    shorten.mockResolvedValueOnce(result('Here is the shortened version: "Recursion needs a base case."'));
    const res = await post({ text: LONG_TEXT, preset: "m" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      output: "Recursion needs a base case.",
      inWords: 32,
      outWords: 5,
    });
  });

  it.each([
    ["empty text", { text: "", preset: "m" }],
    ["too few words", { text: "just a few words", preset: "m" }],
    ["unknown preset", { text: LONG_TEXT, preset: "xl" }],
    ["too many characters", { text: "word ".repeat(1300), preset: "m" }],
  ])("rejects %s with 400 INVALID", async (_name, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, code: "INVALID" });
    expect(shorten).not.toHaveBeenCalled();
  });

  it("rejects cross-site requests", async () => {
    const res = await POST(
      new Request("http://localhost/api/shorten", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://evil.example", Host: "localhost" },
        body: JSON.stringify({ text: LONG_TEXT, preset: "m" }),
      }),
    );
    expect(res.status).toBe(400);
    expect(shorten).not.toHaveBeenCalled();
  });

  it("rejects non-JSON requests", async () => {
    expect((await post("hello", "text/plain")).status).toBe(400);
    expect((await post("{not json")).status).toBe(400);
  });

  it("returns the original when the model can't make it shorter", async () => {
    shorten.mockResolvedValueOnce(result(LONG_TEXT + " Also, extra words."));
    const res = await post({ text: LONG_TEXT, preset: "l" });
    expect(await res.json()).toMatchObject({ ok: true, output: LONG_TEXT, outWords: 32, unchanged: true });
  });

  it("sends the level and an input-scaled word ceiling to the provider", async () => {
    shorten.mockResolvedValue(result("Recursion needs a base case."));
    await post({ text: LONG_TEXT, preset: "s" });
    await post({ text: LONG_TEXT, preset: "l" });
    // 32 input words: S → max(8, 32×0.25) = 8; L → max(25, 32×0.6) = 25.
    expect(shorten.mock.calls.map(([input]) => [input.level, input.ceiling])).toEqual([
      ["s", 8],
      ["l", 25],
    ]);
  });

  it("maps a spent daily quota to 503 with Retry-After", async () => {
    shorten.mockRejectedValueOnce(new ShortenError("QUOTA", "all out", 3600));
    const res = await post({ text: LONG_TEXT, preset: "m" });
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("3600");
    expect(await res.json()).toMatchObject({ code: "QUOTA", retryAfter: 3600, message: expect.stringMatching(/today's free limit/) });
  });

  it("tells the user how long to wait when Groq is only briefly busy", async () => {
    shorten.mockRejectedValueOnce(new ShortenError("QUOTA", "busy", 20));
    const res = await post({ text: LONG_TEXT, preset: "m" });
    expect(await res.json()).toMatchObject({ code: "QUOTA", message: expect.stringMatching(/20s/) });
  });

  it("maps provider failures to 502 without leaking details", async () => {
    shorten.mockRejectedValueOnce(new ShortenError("PROVIDER", "Groq returned 500 (primary)."));
    const res = await post({ text: LONG_TEXT, preset: "m" });
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.code).toBe("PROVIDER");
    expect(body.message).not.toMatch(/Groq|primary/);
  });

  it("keeps the first answer if the stricter retry fails", async () => {
    const tooLong = "word ".repeat(40).trim();
    shorten
      .mockResolvedValueOnce(result(tooLong))
      .mockRejectedValueOnce(new ShortenError("PROVIDER", "timeout", undefined, true));
    const res = await post({ text: LONG_TEXT + " " + LONG_TEXT, preset: "m" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, output: tooLong });
    expect(shorten).toHaveBeenCalledTimes(2);
    expect(shorten.mock.calls[1][0]).toMatchObject({ strict: true });
  });

  it("uses the stricter retry only when it is shorter", async () => {
    const first = "word ".repeat(30).trim();
    shorten.mockResolvedValueOnce(result(first)).mockResolvedValueOnce(result("word ".repeat(35).trim()));
    let res = await post({ text: LONG_TEXT + " " + LONG_TEXT, preset: "m" });
    expect(await res.json()).toMatchObject({ output: first, outWords: 30 });

    shorten.mockResolvedValueOnce(result(first)).mockResolvedValueOnce(result("Short and sweet."));
    res = await post({ text: LONG_TEXT + " " + LONG_TEXT, preset: "m" });
    expect(await res.json()).toMatchObject({ output: "Short and sweet.", outWords: 3 });
  });

  it("never logs the pasted text", async () => {
    shorten.mockRejectedValueOnce(new ShortenError("PROVIDER", "Groq returned 500 (primary)."));
    await post({ text: LONG_TEXT, preset: "m" });
    const logged = vi.mocked(console.error).mock.calls.flat().join(" ");
    expect(logged).not.toContain("Recursion");
  });
});

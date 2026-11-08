import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShortenProvider } from "@/lib/provider/types";

// Small limits for this file only (config is read once per test file).
process.env.GROQ_MODELS = "primary";
process.env.RATE_LIMIT_PER_MIN = "2";
process.env.DAILY_TOKEN_BUDGET_PER_MODEL = "2000";
process.env.TPM_BUDGET_PER_MODEL = "100000";

const shorten = vi.fn<ShortenProvider["shorten"]>();
const getProvider = vi.fn((models?: string[]) => {
  void models;
  return { shorten };
});

vi.mock("@/lib/provider", async () => {
  const types = await import("@/lib/provider/types");
  return { getProvider, ShortenError: types.ShortenError };
});

const { POST } = await import("@/app/api/shorten/route");

const TEXT =
  "Recursion is when a function calls itself to solve a smaller version of the same problem. " +
  "Always define a base case, otherwise the function never stops and you get a stack overflow.";

const post = (ip: string) =>
  POST(
    new Request("http://localhost/api/shorten", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1` },
      body: JSON.stringify({ text: TEXT, preset: "m" }),
    }),
  );

const answer = (tokens: number) => ({
  text: "Recursion needs a base case.",
  model: "primary",
  usage: { inputTokens: tokens, outputTokens: 0 },
});

beforeEach(() => {
  shorten.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("rate limiting", () => {
  it("returns 429 with Retry-After once a visitor exceeds the per-minute limit", async () => {
    shorten.mockResolvedValue(answer(0));
    expect((await post("198.51.100.1")).status).toBe(200);
    expect((await post("198.51.100.1")).status).toBe(200);

    const res = await post("198.51.100.1");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await res.json()).toMatchObject({ code: "RATE_LIMITED", message: expect.stringMatching(/speedster/) });
    expect(shorten).toHaveBeenCalledTimes(2);

    // A different visitor is unaffected.
    expect((await post("198.51.100.2")).status).toBe(200);
  });
});

describe("token budget", () => {
  it("returns QUOTA without calling Groq once the daily budget is spent", async () => {
    shorten.mockResolvedValue(answer(1500));
    expect((await post("203.0.113.1")).status).toBe(200);
    expect(getProvider).toHaveBeenLastCalledWith(["primary"]);

    // 1500 used + ~650 estimated > 2000 budget.
    shorten.mockClear();
    const res = await post("203.0.113.2");
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false, code: "QUOTA", retryAfter: expect.any(Number) });
    expect(shorten).not.toHaveBeenCalled();
  });
});

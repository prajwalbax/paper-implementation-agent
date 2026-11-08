import { describe, expect, it } from "vitest";
import { estimateTokens, hashIp, Limits } from "@/lib/limits";
import { MemoryStore } from "@/lib/limits/store";

// 2026-11-01T23:59:30Z: 30s to the next minute and to UTC midnight.
const LATE = Date.UTC(2026, 10, 1, 23, 59, 30);
// 2026-11-01T12:00:15Z: 45s to the next minute.
const NOON = Date.UTC(2026, 10, 1, 12, 0, 15);

const CFG = { perMin: 2, perDay: 3, dailyTokenBudget: 1000, minuteTokenBudget: 500 };

function setup(start = NOON) {
  let t = start;
  const clock = { set: (v: number) => (t = v), advance: (ms: number) => (t += ms) };
  const now = () => t;
  return { limits: new Limits(new MemoryStore(now), CFG, now), clock };
}

describe("hashIp", () => {
  it("is stable, salted and does not contain the IP", () => {
    const a = hashIp("203.0.113.7", "salt");
    expect(a).toBe(hashIp("203.0.113.7", "salt"));
    expect(a).not.toBe(hashIp("203.0.113.7", "other"));
    expect(a).not.toContain("203.0.113.7");
    expect(a).toHaveLength(32);
  });
});

describe("estimateTokens", () => {
  it("adds prompt and output headroom to the input estimate", () => {
    expect(estimateTokens("a".repeat(400))).toBe(700);
  });
});

describe("Limits.checkRate", () => {
  it("allows up to perMin requests, then blocks until the next minute", async () => {
    const { limits, clock } = setup();
    expect(await limits.checkRate("ip")).toEqual({ ok: true });
    expect(await limits.checkRate("ip")).toEqual({ ok: true });
    expect(await limits.checkRate("ip")).toEqual({ ok: false, retryAfter: 45 });

    clock.advance(60_000);
    expect(await limits.checkRate("ip")).toEqual({ ok: true });
  });

  it("blocks until UTC midnight once the daily cap is used", async () => {
    const { limits, clock } = setup();
    for (let i = 0; i < 3; i++) {
      expect((await limits.checkRate("ip")).ok).toBe(true);
      clock.advance(60_000);
    }
    const res = await limits.checkRate("ip");
    expect(res.ok).toBe(false);
    expect(res).toMatchObject({ retryAfter: expect.any(Number) });
    expect((res as { retryAfter: number }).retryAfter).toBeGreaterThan(3600);
  });

  it("tracks visitors separately", async () => {
    const { limits } = setup();
    await limits.checkRate("a");
    await limits.checkRate("a");
    expect((await limits.checkRate("a")).ok).toBe(false);
    expect((await limits.checkRate("b")).ok).toBe(true);
  });
});

describe("Limits token budget", () => {
  it("keeps every model while there is room", async () => {
    const { limits } = setup();
    expect(await limits.availableModels(["p", "f"], 300)).toEqual({ ok: true, models: ["p", "f"] });
  });

  it("drops a model whose minute budget is spent, keeping order", async () => {
    const { limits } = setup();
    await limits.recordUsage("p", 400);
    expect(await limits.availableModels(["p", "f"], 300)).toEqual({ ok: true, models: ["f"] });
  });

  it("blocks until the next minute when only minute budgets are spent", async () => {
    const { limits, clock } = setup();
    await limits.recordUsage("p", 400);
    await limits.recordUsage("f", 400);
    expect(await limits.availableModels(["p", "f"], 300)).toEqual({ ok: false, retryAfter: 45 });

    clock.advance(60_000);
    expect(await limits.availableModels(["p", "f"], 300)).toEqual({ ok: true, models: ["p", "f"] });
  });

  it("blocks until UTC midnight when a daily budget is spent", async () => {
    const { limits, clock } = setup(LATE - 5 * 60_000);
    // Spread usage over minutes so only the daily budget fills up.
    for (let i = 0; i < 4; i++) {
      await limits.recordUsage("p", 250);
      clock.advance(60_000);
    }
    clock.set(LATE);
    expect(await limits.availableModels(["p"], 100)).toEqual({ ok: false, retryAfter: 30 });

    clock.advance(60_000); // new UTC day
    expect(await limits.availableModels(["p"], 100)).toEqual({ ok: true, models: ["p"] });
  });

  it("ignores zero-token usage (e.g. the mock provider)", async () => {
    const { limits } = setup();
    await limits.recordUsage("p", 0);
    expect(await limits.availableModels(["p"], 500)).toEqual({ ok: true, models: ["p"] });
  });
});

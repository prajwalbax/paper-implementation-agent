import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inputBucket, latencyBucket, markReturning, track } from "@/lib/analytics";

describe("buckets", () => {
  it.each([
    [0, "<50"],
    [49, "<50"],
    [50, "50-149"],
    [399, "150-399"],
    [400, "400+"],
  ])("input %i words → %s", (n, bucket) => {
    expect(inputBucket(n)).toBe(bucket);
  });

  it.each([
    [300, "<1s"],
    [1500, "1-2s"],
    [4999, "2-5s"],
    [12000, "5s+"],
  ])("latency %ims → %s", (ms, bucket) => {
    expect(latencyBucket(ms)).toBe(bucket);
  });
});

describe("track", () => {
  const umamiTrack = vi.fn();
  const store = new Map<string, string>();

  beforeEach(() => {
    umamiTrack.mockReset();
    store.clear();
    vi.stubGlobal("window", { umami: { track: umamiTrack } });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("forwards the event name and data to Umami", () => {
    track({ name: "copy_click", data: { preset: "m" } });
    expect(umamiTrack).toHaveBeenCalledWith("copy_click", { preset: "m" });
  });

  it("does nothing when Umami isn't loaded or is blocked", () => {
    vi.stubGlobal("window", {});
    expect(() => track({ name: "copy_click", data: { preset: "m" } })).not.toThrow();
    vi.stubGlobal("window", { umami: { track: () => { throw new Error("blocked"); } } });
    expect(() => track({ name: "copy_click", data: { preset: "m" } })).not.toThrow();
  });

  it("marks returning visitors with a local flag only", () => {
    expect(markReturning()).toBe(false);
    expect(markReturning()).toBe(true);
    expect([...store.keys()]).toEqual(["shortsman:returning"]);
  });

  it("keeps event payloads to short labels, never free text", () => {
    // Every event type's data is built from presets, buckets, codes and ids; guard the shape.
    track({ name: "shorten_click", data: { preset: "l", input: inputBucket(250), regenerate: false } });
    track({ name: "feedback", data: { vote: "down", preset: "s" } });
    for (const [, data] of umamiTrack.mock.calls) {
      for (const value of Object.values(data as Record<string, unknown>)) {
        expect(String(value).length).toBeLessThanOrEqual(12);
      }
    }
  });
});

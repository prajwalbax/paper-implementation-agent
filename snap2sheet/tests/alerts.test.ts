import { describe, expect, it, vi } from "vitest";

process.env.ALERT_WEBHOOK_URL = "https://alerts.example.test/hook";
const { sendAlert, spendLevel } = await import("@/lib/alerts");

describe("alerts", () => {
  it("computes spend thresholds", () => {
    expect(spendLevel(0, 50)).toBe(0);
    expect(spendLevel(39_999_999, 50)).toBe(0);
    expect(spendLevel(40_000_000, 50)).toBe(80);
    expect(spendLevel(50_000_000, 50)).toBe(100);
  });

  it("posts a Slack/Discord-compatible body and never throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response("ok"));
    await sendAlert("spend_80", "at 80%", fetchMock as unknown as typeof fetch);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://alerts.example.test/hook");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ event: "spend_80" });
    expect(body.text).toContain("at 80%");
    expect(body.content).toBe(body.text);

    const failing = vi.fn(async () => {
      throw new Error("network down");
    });
    await expect(sendAlert("spend_100", "x", failing as unknown as typeof fetch)).resolves.toBeUndefined();
    err.mockRestore();
  });
});

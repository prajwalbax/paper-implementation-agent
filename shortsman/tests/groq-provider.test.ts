import { describe, expect, it, vi } from "vitest";
import { GroqProvider } from "@/lib/provider/groq";
import { ShortenError } from "@/lib/provider/types";

const MODELS = ["primary", "fallback"];
const INPUT = { text: "some long text to shorten", level: "m" as const, ceiling: 15, temperature: 0.3 };

const ok = (content = "Short answer.") =>
  Response.json({
    choices: [{ message: { content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 100, completion_tokens: 20 },
  });

const status = (code: number, headers: Record<string, string> = {}) =>
  new Response("{}", { status: code, headers });

const timeoutError = () => Object.assign(new Error("timed out"), { name: "TimeoutError" });

function setup(responses: Array<Response | Error>, opts: { deadlineMs?: number; clockStep?: number } = {}) {
  const queue = [...responses];
  const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error("unexpected extra fetch");
    if (next instanceof Error) throw next;
    void init;
    return next;
  });
  const sleep = vi.fn(async () => {});
  let clock = 0;
  const provider = new GroqProvider({
    apiKey: "test-key",
    models: MODELS,
    timeoutMs: 10_000,
    deadlineMs: opts.deadlineMs,
    fetch: fetch as unknown as typeof globalThis.fetch,
    sleep,
    random: () => 0.5,
    now: () => (clock += opts.clockStep ?? 0),
  });
  const modelsCalled = () =>
    fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).model as string);
  return { provider, fetch, sleep, modelsCalled };
}

async function expectError(promise: Promise<unknown>) {
  const err = await promise.catch((e) => e);
  expect(err).toBeInstanceOf(ShortenError);
  return err as ShortenError;
}

describe("GroqProvider", () => {
  it("returns text, model and usage on success", async () => {
    const { provider, modelsCalled } = setup([ok("Tiny answer.")]);
    const result = await provider.shorten(INPUT);
    expect(result).toEqual({
      text: "Tiny answer.",
      model: "primary",
      usage: { inputTokens: 100, outputTokens: 20 },
    });
    expect(modelsCalled()).toEqual(["primary"]);
  });

  it("sends the expected request shape", async () => {
    const { provider, fetch } = setup([ok()]);
    await provider.shorten(INPUT);
    const [url, init] = fetch.mock.calls[0];
    const body = JSON.parse(String(init?.body));
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(body).toMatchObject({
      model: "primary",
      temperature: 0.3,
      max_completion_tokens: 1024,
      reasoning_effort: "low",
      include_reasoning: false,
    });
    expect(body.messages[1].content).toContain("<text>");
  });

  it("waits out a short 429 and retries the same model", async () => {
    const { provider, sleep, modelsCalled } = setup([status(429, { "retry-after": "1" }), ok()]);
    await expect(provider.shorten(INPUT)).resolves.toMatchObject({ model: "primary" });
    expect(sleep).toHaveBeenCalledWith(1000);
    expect(modelsCalled()).toEqual(["primary", "primary"]);
  });

  it("falls back to the next model on a long 429", async () => {
    const { provider, sleep, modelsCalled } = setup([status(429, { "retry-after": "3600" }), ok()]);
    await expect(provider.shorten(INPUT)).resolves.toMatchObject({ model: "fallback" });
    expect(sleep).not.toHaveBeenCalled();
    expect(modelsCalled()).toEqual(["primary", "fallback"]);
  });

  it("falls back on a 429 without retry-after", async () => {
    const { provider, modelsCalled } = setup([status(429), ok()]);
    await expect(provider.shorten(INPUT)).resolves.toMatchObject({ model: "fallback" });
    expect(modelsCalled()).toEqual(["primary", "fallback"]);
  });

  it("throws QUOTA with the longest retry-after when every model is exhausted", async () => {
    const { provider } = setup([
      status(429, { "retry-after": "600" }),
      status(429, { "retry-after": "3600" }),
    ]);
    const err = await expectError(provider.shorten(INPUT));
    expect(err.code).toBe("QUOTA");
    expect(err.retryAfter).toBe(3600);
  });

  it("retries once after a 5xx with jitter", async () => {
    const { provider, sleep, modelsCalled } = setup([status(503), ok()]);
    await expect(provider.shorten(INPUT)).resolves.toMatchObject({ model: "primary" });
    expect(sleep).toHaveBeenCalledWith(550);
    expect(modelsCalled()).toEqual(["primary", "primary"]);
  });

  it("throws PROVIDER after two 5xx in a row", async () => {
    const { provider, fetch } = setup([status(500), status(502)]);
    const err = await expectError(provider.shorten(INPUT));
    expect(err.code).toBe("PROVIDER");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("retries a timeout once, then throws PROVIDER", async () => {
    const { provider, fetch } = setup([timeoutError(), timeoutError()]);
    const err = await expectError(provider.shorten(INPUT));
    expect(err.code).toBe("PROVIDER");
    expect(err.message).toMatch(/timed out/);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("recovers when a network error is followed by success", async () => {
    const { provider } = setup([new TypeError("fetch failed"), ok()]);
    await expect(provider.shorten(INPUT)).resolves.toMatchObject({ text: "Short answer." });
  });

  it("does not retry a rejected API key", async () => {
    const { provider, fetch } = setup([status(401)]);
    const err = await expectError(provider.shorten(INPUT));
    expect(err.code).toBe("CONFIG");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not retry other 4xx errors", async () => {
    const { provider, fetch } = setup([status(400)]);
    const err = await expectError(provider.shorten(INPUT));
    expect(err.code).toBe("PROVIDER");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("treats an empty completion as a non-retryable PROVIDER error", async () => {
    const { provider, fetch } = setup([ok("")]);
    const err = await expectError(provider.shorten(INPUT));
    expect(err.code).toBe("PROVIDER");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("stops retrying once the deadline is too close", async () => {
    // Each clock read advances 1s; with a 2.5s budget only the first attempt fits.
    const { provider, fetch } = setup([status(503), ok()], { deadlineMs: 2500, clockStep: 1000 });
    const err = await expectError(provider.shorten(INPUT));
    expect(err.code).toBe("PROVIDER");
    expect(err.message).toMatch(/Ran out of time/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

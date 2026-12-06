import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { ClaudeExtractor } from "@/lib/extract/claude";
import { MOCK_EXTRACTION } from "@/lib/extract/mock";
import { ExtractError } from "@/lib/extract/types";
import { normalizeExtraction, validateReceipt } from "@/lib/validate";
import { TODAY } from "./fixtures";

const image = { data: Buffer.from("fake"), mediaType: "image/jpeg" as const };
const usage = { input_tokens: 1500, output_tokens: 600 };

function fakeClient(impl: (params: Record<string, unknown>) => unknown) {
  const parse = vi.fn(async (params: Record<string, unknown>) => impl(params));
  return { client: { beta: { messages: { parse } } } as unknown as Anthropic, parse };
}

// Loose view of the request params for assertions.
type Params = {
  model: string;
  fallbacks: unknown;
  betas: string[];
  output_config: { effort: string; format: unknown };
  messages: { content: unknown[] }[];
};
const firstCall = (parse: ReturnType<typeof vi.fn>) => parse.mock.calls[0][0] as unknown as Params;

const make = (client: Anthropic) => new ClaudeExtractor({ model: "claude-opus-5-5", effort: "low", timeoutMs: 1000 }, client);

describe("ClaudeExtractor", () => {
  it("sends the image with a schema, effort and refusal fallback", async () => {
    const { client, parse } = fakeClient(() => ({ stop_reason: "end_turn", parsed_output: MOCK_EXTRACTION, model: "claude-opus-5-5", usage }));
    const res = await make(client).extract(image);
    expect(res.extraction.vendor_name).toBe("Udupi Grand Restaurant");
    expect(res.usage).toEqual({ inputTokens: 1500, outputTokens: 600 });
    const p = firstCall(parse);
    expect(p.model).toBe("claude-opus-5-5");
    expect(p.fallbacks).toBe("default");
    expect(p.betas).toContain("server-side-fallback-2026-07-01");
    expect(p.output_config.effort).toBe("low");
    expect(p.output_config.format).toBeDefined();
    expect(p.messages[0].content[0]).toMatchObject({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "ZmFrZQ==" } });
    expect(p).not.toHaveProperty("temperature");
  });

  it("allows per-call model/effort overrides (for evals)", async () => {
    const { client, parse } = fakeClient(() => ({ stop_reason: "end_turn", parsed_output: MOCK_EXTRACTION, model: "x", usage }));
    await make(client).extract(image, { model: "claude-haiku-5-5", effort: "medium" });
    const p = firstCall(parse);
    expect(p.model).toBe("claude-haiku-5-5");
    expect(p.output_config.effort).toBe("medium");
  });

  it.each([
    ["refusal", "REFUSED"],
    ["max_tokens", "TRUNCATED"],
  ])("maps stop_reason %s", async (stop, code) => {
    const { client } = fakeClient(() => ({ stop_reason: stop, parsed_output: null, model: "m", usage }));
    await expect(make(client).extract(image)).rejects.toMatchObject({ code });
  });

  it("rejects unparsed output", async () => {
    const { client } = fakeClient(() => ({ stop_reason: "end_turn", parsed_output: null, model: "m", usage }));
    await expect(make(client).extract(image)).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
  });

  it("maps SDK errors", async () => {
    const rate = new Anthropic.RateLimitError(429, { error: {} }, "rate", new Headers());
    const { client } = fakeClient(() => {
      throw rate;
    });
    const err = await make(client).extract(image).catch((e) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect(err.code).toBe("RATE_LIMITED");

    const auth = new Anthropic.AuthenticationError(401, { error: {} }, "auth", new Headers());
    const c2 = fakeClient(() => {
      throw auth;
    });
    await expect(make(c2.client).extract(image)).rejects.toMatchObject({ code: "CONFIG" });
  });
});

describe("mock fixture", () => {
  it("has exactly the deliberate total mistake", () => {
    const { data, flags } = normalizeExtraction(MOCK_EXTRACTION);
    const codes = [...flags, ...validateReceipt(data, TODAY)].map((f) => f.code).sort();
    expect(codes).toEqual(["low_confidence", "total_mismatch"]);
    expect(validateReceipt({ ...data, total: "1770.00" }, TODAY)).toEqual([]);
  });
});

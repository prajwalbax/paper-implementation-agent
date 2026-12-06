import { describe, expect, it, vi } from "vitest";
import { MOCK_EXTRACTION } from "@/lib/extract/mock";
import { OPENROUTER_DEFAULT_MODEL, OpenRouterExtractor } from "@/lib/extract/openrouter";

const image = { data: Buffer.from("fake"), mediaType: "image/jpeg" as const };

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const ok = (content: string, extra: Record<string, unknown> = {}) =>
  reply({
    model: OPENROUTER_DEFAULT_MODEL,
    choices: [{ message: { content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 965, completion_tokens: 400, cost: 0 },
    ...extra,
  });

function make(responses: (() => Response)[], opts: Partial<ConstructorParameters<typeof OpenRouterExtractor>[0]> = {}) {
  const fetchMock = vi.fn(async () => responses.shift()!());
  const ex = new OpenRouterExtractor({
    apiKey: "test-key",
    model: OPENROUTER_DEFAULT_MODEL,
    fallbackModels: ["google/gemma-4-31b-it:free"],
    effort: "low",
    timeoutMs: 1000,
    fetch: fetchMock as unknown as typeof fetch,
    sleep: async () => {},
    ...opts,
  });
  return { ex, fetchMock };
}

const sentBody = (fetchMock: ReturnType<typeof vi.fn>, i = 0) =>
  JSON.parse((fetchMock.mock.calls[i] as unknown as [string, RequestInit])[1].body as string);

describe("OpenRouterExtractor", () => {
  it("sends the image, a strict JSON schema, fallbacks and reasoning effort", async () => {
    const { ex, fetchMock } = make([() => ok(JSON.stringify(MOCK_EXTRACTION))]);
    const res = await ex.extract(image);
    expect(res.extraction.vendor_name).toBe("Udupi Grand Restaurant");
    expect(res.costMicros).toBe(0);
    expect(res.usage).toEqual({ inputTokens: 965, outputTokens: 400 });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const body = sentBody(fetchMock);
    expect(body.models).toEqual([OPENROUTER_DEFAULT_MODEL, "google/gemma-4-31b-it:free"]);
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.response_format.json_schema.schema.properties.total).toBeDefined();
    expect(body.reasoning).toEqual({ effort: "low" });
    expect(body.messages[1].content[1].image_url.url).toBe("data:image/jpeg;base64,ZmFrZQ==");
  });

  it("uses a single model when there are no fallbacks", async () => {
    const { ex, fetchMock } = make([() => ok(JSON.stringify(MOCK_EXTRACTION))], { fallbackModels: [] });
    await ex.extract(image, { model: "google/gemma-4-31b-it:free", effort: "max" });
    const body = sentBody(fetchMock);
    expect(body.model).toBe("google/gemma-4-31b-it:free");
    expect(body.models).toBeUndefined();
    expect(body.reasoning).toEqual({ effort: "high" });
  });

  it("accepts JSON wrapped in a code fence", async () => {
    const { ex } = make([() => ok("```json\n" + JSON.stringify(MOCK_EXTRACTION) + "\n```")]);
    expect((await ex.extract(image)).extraction.total).toBe("1870.00");
  });

  it("retries once on a rate limit, then succeeds", async () => {
    const { ex, fetchMock } = make([() => reply({ error: { code: 429, message: "slow down" } }, 429), () => ok(JSON.stringify(MOCK_EXTRACTION))]);
    await ex.extract(image);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries once on invalid output, then gives up", async () => {
    const { ex, fetchMock } = make([() => ok("not json"), () => ok(JSON.stringify({ total: 5 }))]);
    await expect(ex.extract(image)).rejects.toMatchObject({ code: "INVALID_OUTPUT" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    [401, "CONFIG"],
    [402, "CONFIG"],
    [400, "PROVIDER"],
  ])("maps HTTP %i to %s without retrying", async (status, code) => {
    const { ex, fetchMock } = make([() => reply({ error: { code: status, message: "x" } }, status)]);
    await expect(ex.extract(image)).rejects.toMatchObject({ code });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps provider errors returned with HTTP 200", async () => {
    const { ex } = make([() => reply({ error: { code: 502, message: "upstream" } }), () => reply({ error: { code: 502, message: "upstream" } })]);
    await expect(ex.extract(image)).rejects.toMatchObject({ code: "PROVIDER" });
  });

  it("maps refusals and truncation", async () => {
    const refused = make([() => reply({ choices: [{ message: { content: "" }, finish_reason: "content_filter" }] })]);
    await expect(refused.ex.extract(image)).rejects.toMatchObject({ code: "REFUSED" });
    const long = () => reply({ choices: [{ message: { content: "{" }, finish_reason: "length" }] });
    const truncated = make([long, long]);
    await expect(truncated.ex.extract(image)).rejects.toMatchObject({ code: "TRUNCATED" });
  });

  it("fails fast without an API key", async () => {
    const { ex, fetchMock } = make([], { apiKey: undefined });
    await expect(ex.extract(image)).rejects.toMatchObject({ code: "CONFIG" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

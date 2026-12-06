import { z } from "zod";
import { ExtractionSchema } from "../schema";
import { EXTRACT_PROMPT_VERSION, SYSTEM_PROMPT, USER_INSTRUCTION } from "./prompt";
import { ExtractError, type ExtractImage, type Extractor, type ExtractResult } from "./types";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

/** Free vision model with strict JSON-schema output (checked against OpenRouter's model list, 2026-12). */
export const OPENROUTER_DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl:free";

// Generated once from the same zod schema the app validates against.
const JSON_SCHEMA = z.toJSONSchema(ExtractionSchema, { target: "draft-7" });

export interface OpenRouterOptions {
  apiKey: string | undefined;
  model: string;
  fallbackModels?: string[];
  effort?: string;
  timeoutMs: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

interface ChatResponse {
  model?: string;
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { code?: number; message?: string };
}

/** OpenRouter's reasoning effort takes low | medium | high. */
const reasoningEffort = (e: string | undefined) => (e === "low" || e === "medium" ? e : "high");

export class OpenRouterExtractor implements Extractor {
  private fetchImpl: typeof fetch;
  private sleep: (ms: number) => Promise<void>;

  constructor(private opts: OpenRouterOptions) {
    this.fetchImpl = opts.fetch ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  async extract(image: ExtractImage, overrides: { model?: string; effort?: string } = {}): Promise<ExtractResult> {
    if (!this.opts.apiKey) throw new ExtractError("CONFIG", "OPENROUTER_API_KEY is not set.");
    // One retry for transient failures (free models are often rate limited or briefly overloaded).
    try {
      return await this.once(image, overrides);
    } catch (e) {
      if (!(e instanceof ExtractError) || !e.retryable) throw e;
      await this.sleep(e.code === "RATE_LIMITED" ? 3000 : 800);
      return this.once(image, overrides);
    }
  }

  private async once(image: ExtractImage, overrides: { model?: string; effort?: string }): Promise<ExtractResult> {
    const model = overrides.model ?? this.opts.model;
    const fallbacks = (this.opts.fallbackModels ?? []).filter((m) => m !== model);
    const body = {
      ...(fallbacks.length ? { models: [model, ...fallbacks] } : { model }),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: USER_INSTRUCTION },
            { type: "image_url", image_url: { url: `data:${image.mediaType};base64,${image.data.toString("base64")}` } },
          ],
        },
      ],
      response_format: { type: "json_schema", json_schema: { name: "receipt", strict: true, schema: JSON_SCHEMA } },
      reasoning: { effort: reasoningEffort(overrides.effort ?? this.opts.effort) },
      usage: { include: true },
    };

    let res: Response;
    try {
      res = await this.fetchImpl(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.opts.apiKey}`,
          "Content-Type": "application/json",
          "X-Title": "Snap-to-Sheet",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.opts.timeoutMs),
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new ExtractError("PROVIDER", timedOut ? "OpenRouter timed out." : "Couldn't reach OpenRouter.", true);
    }

    const json = (await res.json().catch(() => null)) as ChatResponse | null;
    if (!res.ok || json?.error) {
      const status = res.ok ? (json?.error?.code ?? 500) : res.status;
      const msg = json?.error?.message ?? `HTTP ${status}`;
      if (status === 401 || status === 403) throw new ExtractError("CONFIG", `OpenRouter rejected the API key: ${msg}`);
      if (status === 402) throw new ExtractError("CONFIG", `OpenRouter account has no credits for this model: ${msg}`);
      if (status === 429) throw new ExtractError("RATE_LIMITED", `OpenRouter rate limit: ${msg}`, true);
      if (status === 400) throw new ExtractError("PROVIDER", `OpenRouter rejected the request: ${msg}`);
      throw new ExtractError("PROVIDER", `OpenRouter error (${status}): ${msg}`, status >= 500 || status === 408);
    }

    const choice = json?.choices?.[0];
    const usage = { inputTokens: json?.usage?.prompt_tokens ?? 0, outputTokens: json?.usage?.completion_tokens ?? 0 };
    if (choice?.finish_reason === "content_filter" || choice?.message?.refusal) {
      throw new ExtractError("REFUSED", "The model declined to read this image.");
    }
    if (choice?.finish_reason === "length") {
      throw new ExtractError("TRUNCATED", "The receipt was too long to read in one go.", true);
    }
    const text = choice?.message?.content ?? "";
    let parsed;
    try {
      // Some models wrap JSON in a code fence despite response_format.
      parsed = ExtractionSchema.safeParse(JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "")));
    } catch {
      throw new ExtractError("INVALID_OUTPUT", "The model's answer wasn't valid JSON.", true);
    }
    if (!parsed.success) {
      throw new ExtractError("INVALID_OUTPUT", "The model's answer didn't match the receipt schema.", true);
    }
    return {
      extraction: parsed.data,
      model: json?.model ?? model,
      promptVersion: EXTRACT_PROMPT_VERSION,
      usage,
      costMicros: typeof json?.usage?.cost === "number" ? Math.round(json.usage.cost * 1_000_000) : undefined,
    };
  }
}

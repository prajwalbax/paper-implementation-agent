import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ExtractionSchema } from "../schema";
import { EXTRACT_PROMPT_VERSION, SYSTEM_PROMPT, USER_INSTRUCTION } from "./prompt";
import { ExtractError, type ExtractImage, type Extractor, type ExtractResult } from "./types";

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export class ClaudeExtractor implements Extractor {
  private client: Anthropic;

  constructor(
    private defaults: { model: string; effort: Effort; timeoutMs: number },
    client?: Anthropic,
  ) {
    // Zero-arg client: picks up ANTHROPIC_API_KEY, or an `ant auth login` profile locally.
    this.client = client ?? new Anthropic({ timeout: defaults.timeoutMs, maxRetries: 2 });
  }

  async extract(image: ExtractImage, opts: { model?: string; effort?: string } = {}): Promise<ExtractResult> {
    const model = opts.model ?? this.defaults.model;
    const effort = (opts.effort ?? this.defaults.effort) as Effort;

    let response;
    try {
      response = await this.client.beta.messages.parse({
        model,
        max_tokens: 16000,
        // Server-side retry on another model if this one declines for policy reasons.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: SYSTEM_PROMPT,
        output_config: { effort, format: betaZodOutputFormat(ExtractionSchema) },
        messages: [
          {
            role: "user",
            content: [
              { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data.toString("base64") } },
              { type: "text", text: USER_INSTRUCTION },
            ],
          },
        ],
      });
    } catch (err) {
      throw mapError(err);
    }

    const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
    if (response.stop_reason === "refusal") {
      throw new ExtractError("REFUSED", "The model declined to read this image.");
    }
    if (response.stop_reason === "max_tokens") {
      throw new ExtractError("TRUNCATED", "The receipt was too long to read in one go.", true);
    }
    const parsed = response.parsed_output;
    if (!parsed) {
      throw new ExtractError("INVALID_OUTPUT", "The model's answer didn't match the receipt schema.", true);
    }
    return { extraction: parsed, model: response.model, promptVersion: EXTRACT_PROMPT_VERSION, usage };
  }
}

function mapError(err: unknown): ExtractError {
  if (err instanceof ExtractError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new ExtractError("CONFIG", "Claude credentials are missing or invalid.");
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new ExtractError("RATE_LIMITED", "Claude is rate limiting us.", true);
  }
  if (err instanceof Anthropic.BadRequestError) {
    return new ExtractError("PROVIDER", `Claude rejected the request: ${err.message}`);
  }
  if (err instanceof Anthropic.APIError) {
    return new ExtractError("PROVIDER", `Claude API error (${err.status ?? "network"}).`, true);
  }
  // Credentials not configured at all surface as a plain Error from the client constructor/request.
  if (err instanceof Error && /api key|auth|credential/i.test(err.message)) {
    return new ExtractError("CONFIG", "Claude credentials are not configured.");
  }
  if (err instanceof SyntaxError || (err instanceof Error && err.name === "ZodError")) {
    return new ExtractError("INVALID_OUTPUT", "The model's answer didn't match the receipt schema.", true);
  }
  return new ExtractError("PROVIDER", err instanceof Error ? err.message : "Unknown extraction error.", true);
}

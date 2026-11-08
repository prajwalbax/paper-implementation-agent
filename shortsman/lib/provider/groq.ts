import "server-only";
import { buildMessages } from "../prompt";
import { ShortenError, type ShortenInput, type ShortenProvider, type ShortenResult } from "./types";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

// Includes the model's hidden reasoning tokens. Tighter caps (256–400) made it run out
// mid-reasoning and return no text; only generated tokens are billed, so headroom is free.
// Grows with the word ceiling, since L on a long input can need a few hundred words.
function maxCompletionTokens(ceiling: number): number {
  return Math.min(4096, Math.max(1024, ceiling * 3 + 600));
}

// Wait out a 429 on the same model only when Groq says it clears this quickly.
const MAX_QUOTA_WAIT_S = 2;
// Don't start an attempt with less time than this left before the deadline.
const MIN_ATTEMPT_MS = 1500;

type GroqResponse = {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

export type GroqOptions = {
  apiKey: string;
  models: string[];
  /** Per-attempt timeout. */
  timeoutMs: number;
  /** Budget for the whole call including retries; keep under the route's maxDuration. */
  deadlineMs?: number;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
};

export class GroqProvider implements ShortenProvider {
  private fetch: typeof fetch;
  private sleep: (ms: number) => Promise<void>;
  private random: () => number;
  private now: () => number;
  private deadlineMs: number;

  constructor(private opts: GroqOptions) {
    this.fetch = opts.fetch ?? fetch;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.random = opts.random ?? Math.random;
    this.now = opts.now ?? Date.now;
    this.deadlineMs = opts.deadlineMs ?? 12_000;
  }

  /**
   * Tries models in order. Per model: one retry for transient errors (5xx, network, timeout)
   * or a short 429. A longer 429 moves on to the next model, which has its own quota.
   */
  async shorten(input: ShortenInput): Promise<ShortenResult> {
    const deadline = this.now() + this.deadlineMs;
    let quotaRetryAfter: number | undefined;

    for (const model of this.opts.models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const remaining = deadline - this.now();
        if (remaining < MIN_ATTEMPT_MS) {
          throw new ShortenError("PROVIDER", "Ran out of time before Groq answered.");
        }

        try {
          return await this.call(model, input, Math.min(this.opts.timeoutMs, remaining));
        } catch (err) {
          if (!(err instanceof ShortenError)) throw err;

          if (err.code === "QUOTA") {
            const wait = err.retryAfter;
            if (attempt === 0 && wait !== undefined && wait <= MAX_QUOTA_WAIT_S) {
              await this.sleep(wait * 1000);
              continue;
            }
            if (wait !== undefined) quotaRetryAfter = Math.max(quotaRetryAfter ?? 0, wait);
            break;
          }

          if (err.retryable && attempt === 0) {
            await this.sleep(300 + this.random() * 500);
            continue;
          }
          throw err;
        }
      }
    }

    throw new ShortenError("QUOTA", "All models are out of quota.", quotaRetryAfter);
  }

  private async call(model: string, input: ShortenInput, timeoutMs: number): Promise<ShortenResult> {
    let res: Response;
    try {
      res = await this.fetch(GROQ_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.opts.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: buildMessages(input.text, input.level, input.ceiling, input.strict),
          temperature: input.temperature,
          max_completion_tokens: maxCompletionTokens(input.ceiling),
          reasoning_effort: "low",
          include_reasoning: false,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const timedOut = err instanceof Error && err.name === "TimeoutError";
      throw new ShortenError(
        "PROVIDER",
        timedOut ? `Groq timed out (${model}).` : `Could not reach Groq (${model}).`,
        undefined,
        true,
      );
    }

    if (res.status === 429) {
      const header = Number(res.headers.get("retry-after"));
      const retryAfter = Number.isFinite(header) && header > 0 ? Math.ceil(header) : undefined;
      throw new ShortenError("QUOTA", `Groq rate limit hit (${model}).`, retryAfter);
    }
    if (res.status === 401 || res.status === 403) {
      throw new ShortenError("CONFIG", `Groq rejected the API key (${res.status}).`);
    }
    if (!res.ok) {
      throw new ShortenError("PROVIDER", `Groq returned ${res.status} (${model}).`, undefined, res.status >= 500);
    }

    let data: GroqResponse;
    try {
      data = (await res.json()) as GroqResponse;
    } catch {
      throw new ShortenError("PROVIDER", `Groq sent unreadable JSON (${model}).`, undefined, true);
    }

    const content = data.choices?.[0]?.message?.content?.trim();
    if (!content) {
      const reason = data.choices?.[0]?.finish_reason ?? "unknown";
      throw new ShortenError("PROVIDER", `Groq returned no text (${model}, ${reason}).`);
    }

    return {
      text: content,
      model,
      usage: {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
      },
    };
  }
}

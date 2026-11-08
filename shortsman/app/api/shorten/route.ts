import { getServerConfig } from "@/lib/config";
import { cleanOutput } from "@/lib/postprocess";
import { countWords, wordCeiling, type ShortenErrorCode, type ShortenResponse } from "@/lib/presets";
import { estimateTokens, getLimits, hashIp } from "@/lib/limits";
import { getProvider, ShortenError } from "@/lib/provider";
import type { ShortenResult } from "@/lib/provider/types";
import { makeRequestSchema } from "@/lib/validate";

export const maxDuration = 15;

const MAX_BODY_BYTES = 16 * 1024;

const STATUS: Record<ShortenErrorCode, number> = {
  INVALID: 400,
  RATE_LIMITED: 429,
  QUOTA: 503,
  PROVIDER: 502,
  CONFIG: 500,
};

// User-facing copy; internal details only go to the server log (never the pasted text).
const MESSAGES: Record<ShortenErrorCode, string> = {
  INVALID: "That input doesn't look right.",
  RATE_LIMITED: "Easy, speedster. Try again in a moment.",
  QUOTA: "We've hit today's free limit. Back soon!",
  PROVIDER: "Our scissors slipped. Try again?",
  CONFIG: "Shortsman isn't set up properly yet. Please try later.",
};

// A short Groq wait means a busy minute, not a spent daily quota.
const BUSY_THRESHOLD_S = 60;

function fail(code: ShortenErrorCode, message = MESSAGES[code], retryAfter?: number) {
  if (code === "QUOTA" && retryAfter !== undefined && retryAfter <= BUSY_THRESHOLD_S) {
    message = `Lots of snipping going on. Try again in ${retryAfter}s.`;
  }
  if (code === "RATE_LIMITED" && retryAfter !== undefined) {
    message =
      retryAfter <= BUSY_THRESHOLD_S
        ? `Easy, speedster. Try again in ${retryAfter}s.`
        : "You've used today's free shortens. Come back tomorrow!";
  }
  const body: ShortenResponse = { ok: false, code, message, retryAfter };
  const headers = retryAfter !== undefined ? { "Retry-After": String(retryAfter) } : undefined;
  return Response.json(body, { status: STATUS[code], headers });
}

// Browsers send Origin on cross-site POSTs; non-browser clients without one are left to the rate limiter.
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (request.headers.get("host") ?? new URL(request.url).host);
  } catch {
    return false;
  }
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return fail("INVALID", "Send JSON.");
  }

  if (!isSameOrigin(request)) {
    return fail("INVALID", "Requests from other sites aren't allowed.");
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return fail("INVALID", "That's too much text.");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail("INVALID", "Send valid JSON.");
  }

  let config;
  try {
    config = getServerConfig();
  } catch (err) {
    console.error("[shorten] config error:", (err as Error).message);
    return fail("CONFIG");
  }

  const parsed = makeRequestSchema({
    maxChars: config.MAX_INPUT_CHARS,
    minWords: config.MIN_INPUT_WORDS,
  }).safeParse(json);
  if (!parsed.success) {
    return fail("INVALID", parsed.error.issues[0]?.message);
  }

  const { text, preset, regenerate } = parsed.data;
  const inWords = countWords(text);
  const ceiling = wordCeiling(preset, inWords);

  const { limits, salt } = getLimits();
  let models = config.GROQ_MODELS;

  // Counter-store outages fail open: Groq's own 429s still cap usage.
  try {
    const rate = await limits.checkRate(hashIp(clientIp(request), salt));
    if (!rate.ok) return fail("RATE_LIMITED", undefined, rate.retryAfter);

    const budget = await limits.availableModels(models, estimateTokens(text, ceiling));
    if (!budget.ok) return fail("QUOTA", undefined, budget.retryAfter);
    models = budget.models;
  } catch (err) {
    console.error("[shorten] limits unavailable:", (err as Error)?.name);
  }

  const record = async (r: ShortenResult) => {
    try {
      await limits.recordUsage(r.model, r.usage.inputTokens + r.usage.outputTokens);
    } catch (err) {
      console.error("[shorten] could not record usage:", (err as Error)?.name);
    }
  };

  try {
    const provider = getProvider(models);
    const temperature = regenerate ? 0.6 : 0.3;
    let result = await provider.shorten({ text, level: preset, ceiling, temperature });
    await record(result);
    let output = cleanOutput(result.text);

    // Over the ceiling: one stricter retry, kept only if it's actually shorter.
    // If the retry fails, the first answer is still usable.
    if (output && countWords(output) > ceiling) {
      try {
        result = await provider.shorten({ text, level: preset, ceiling, temperature, strict: true });
        await record(result);
        const retried = cleanOutput(result.text);
        if (retried && countWords(retried) < countWords(output)) output = retried;
      } catch (err) {
        console.error("[shorten] strict retry failed:", err instanceof ShortenError ? err.code : "unknown");
      }
    }

    if (!output) {
      return fail("INVALID", "We couldn't find anything to shorten there.");
    }

    // Nothing to cut (e.g. already concise): hand back the original rather than a longer rewrite.
    const outWords = countWords(output);
    const body: ShortenResponse =
      outWords >= inWords
        ? { ok: true, output: text, inWords, outWords: inWords, unchanged: true }
        : { ok: true, output, inWords, outWords };
    return Response.json(body);
  } catch (err) {
    if (err instanceof ShortenError) {
      console.error(`[shorten] ${err.code}: ${err.message}`);
      return fail(err.code, undefined, err.retryAfter);
    }
    console.error("[shorten] unexpected error:", (err as Error)?.name);
    return fail("PROVIDER");
  }
}

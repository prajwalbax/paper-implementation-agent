/**
 * Prompt eval: runs every sample through the real Groq API and checks the output.
 *
 *   npm run eval                      # all samples, first model in GROQ_MODELS
 *   npm run eval -- --only git-undo-commit,photosynthesis
 *   npm run eval -- --model openai/gpt-oss-120b --delay 4000
 *
 * Uses GROQ_API_KEY from .env.local. ~20 calls ≈ 20K tokens, paced to stay under the free-tier TPM.
 * Exits non-zero if fewer than PASS_THRESHOLD samples pass.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { cleanOutput } from "../lib/postprocess";
import { countWords, wordCeiling } from "../lib/presets";
import { PROMPT_VERSION } from "../lib/prompt";
import { GroqProvider } from "../lib/provider/groq";
import { ShortenError } from "../lib/provider/types";
import { checkOutput } from "./checks";
import { SAMPLES } from "./samples";

const PASS_THRESHOLD = 18;

loadEnvConfig(process.cwd());

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    console.error("GROQ_API_KEY is not set (add it to .env.local).");
    process.exit(2);
  }
  const model = arg("model") ?? (process.env.GROQ_MODELS ?? "openai/gpt-oss-120b").split(",")[0].trim();
  const delayMs = Number(arg("delay") ?? 7000);
  const only = arg("only")?.split(",");
  const samples = only ? SAMPLES.filter((s) => only.includes(s.id)) : SAMPLES;

  // One model only, so a 429 doesn't silently switch what we're measuring.
  const provider = new GroqProvider({ apiKey, models: [model], timeoutMs: 15_000, deadlineMs: 30_000 });

  console.log(`Prompt ${PROMPT_VERSION} · ${model} · ${samples.length} samples\n`);
  const results = [];

  for (const [i, sample] of samples.entries()) {
    if (i > 0) await sleep(delayMs);
    const inWords = countWords(sample.text);
    const ceiling = wordCeiling(sample.preset, inWords);
    const input = { text: sample.text, level: sample.preset, ceiling, temperature: 0.3 };
    const started = Date.now();
    let raw = "";
    let strictRetry = false;
    let tokens = 0;
    let error: string | undefined;

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        let r = await provider.shorten(input);
        tokens += r.usage.inputTokens + r.usage.outputTokens;
        raw = r.text;
        // Same rule as the API route: over the ceiling gets one stricter retry, kept only if shorter.
        const first = cleanOutput(raw);
        if (first && countWords(first) > ceiling) {
          strictRetry = true;
          r = await provider.shorten({ ...input, strict: true });
          tokens += r.usage.inputTokens + r.usage.outputTokens;
          const retried = cleanOutput(r.text);
          if (retried && countWords(retried) < countWords(first)) raw = r.text;
        }
        error = undefined;
        break;
      } catch (err) {
        error = err instanceof ShortenError ? `${err.code}: ${err.message}` : String(err);
        if (err instanceof ShortenError && err.code === "QUOTA") {
          const wait = Math.min(err.retryAfter ?? 20, 90);
          console.log(`  …rate limited, waiting ${wait}s`);
          await sleep(wait * 1000);
          continue;
        }
        break;
      }
    }

    const cleaned = error ? null : cleanOutput(raw);
    const checks = error ? [{ name: "request", pass: false, detail: error }] : checkOutput(sample, ceiling, raw, cleaned);
    const pass = checks.every((c) => c.pass);
    const failed = checks.filter((c) => !c.pass);

    console.log(`${pass ? "✓" : "✗"} ${sample.id} [${sample.preset.toUpperCase()} ${inWords}→${countWords(cleaned ?? "")} words, ceiling ${ceiling}]${strictRetry ? " (strict retry)" : ""}`);
    console.log(`    ${cleaned ?? "(no output)"}`);
    for (const c of failed) console.log(`    ✗ ${c.name}${c.detail ? ` (${c.detail})` : ""}`);

    results.push({
      id: sample.id,
      category: sample.category,
      preset: sample.preset,
      pass,
      raw,
      output: cleaned,
      words: countWords(cleaned ?? ""),
      strictRetry,
      tokens,
      ms: Date.now() - started,
      checks,
    });
  }

  const passed = results.filter((r) => r.pass).length;
  const tokens = results.reduce((sum, r) => sum + r.tokens, 0);
  console.log(`\n${passed}/${results.length} passed · ${tokens.toLocaleString()} tokens`);

  mkdirSync("eval/results", { recursive: true });
  const file = `eval/results/${new Date().toISOString().replace(/[:.]/g, "-")}-${PROMPT_VERSION}-${model.replace(/\W+/g, "_")}.json`;
  writeFileSync(file, JSON.stringify({ promptVersion: PROMPT_VERSION, model, passed, total: results.length, tokens, results }, null, 2));
  console.log(`Saved ${file}`);

  if (!only && passed < PASS_THRESHOLD) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

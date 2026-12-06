/*
 * Runs every sample in eval/samples through the real extractor + validator and scores it.
 *
 *   npm run eval
 *   npm run eval -- --only synth-fuel-upi,synth-restaurant-cgst
 *   npm run eval -- --model google/gemma-4-31b-it:free --effort medium
 *   npm run eval -- --provider anthropic --model claude-haiku-5-5
 *   npm run eval -- --mock          (harness smoke test, no API calls)
 *   npm run eval -- --fallbacks openrouter/free   (include OpenRouter fallbacks; off by default)
 *
 * Writes eval/results/<timestamp>-<promptVersion>-<model>-<effort>.json and exits 1 below the gates.
 */
import nextEnv from "@next/env";

const { loadEnvConfig } = nextEnv;
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

loadEnvConfig(process.cwd());

const { createExtractor } = await import("../lib/extract/factory");
const { MockExtractor } = await import("../lib/extract/mock");
const { EXTRACT_PROMPT_VERSION } = await import("../lib/extract/prompt");
const { ExtractError } = await import("../lib/extract/types");
const { prepareImage } = await import("../lib/image");
const { mergeFlags, normalizeExtraction, validateReceipt } = await import("../lib/validate");
const { scoreSample } = await import("./score");
type Expected = import("./score").Expected;
type FieldResult = import("./score").FieldResult;

const { values } = parseArgs({
  options: {
    only: { type: "string" },
    model: { type: "string" },
    effort: { type: "string" },
    concurrency: { type: "string", default: "3" },
    // Exercise the harness without API calls (every sample gets the same fixture).
    mock: { type: "boolean", default: false },
    provider: { type: "string" },
    // Off by default so a run measures the chosen model alone, not whatever it fell back to.
    fallbacks: { type: "string" },
  },
});

const provider = (values.provider ?? process.env.EXTRACT_PROVIDER ?? "openrouter") as "openrouter" | "anthropic";
const effort = values.effort ?? process.env.EXTRACT_EFFORT ?? "low";
const priceIn = Number(process.env.PRICE_INPUT_PER_MTOK ?? 4);
const priceOut = Number(process.env.PRICE_OUTPUT_PER_MTOK ?? 20);

// Phase 1 gates (see plan): ≥80% of samples produce a valid result; totals/dates target 90%.
const GATE_VALID = 0.8;
const GATE_TOTAL_DATE = 0.9;

const dir = path.join(process.cwd(), "eval", "samples");
const only = values.only?.split(",");
const ids = (await readdir(dir))
  .filter((f) => f.endsWith(".expected.json"))
  .map((f) => f.replace(".expected.json", ""))
  .filter((id) => !only || only.includes(id))
  .sort();

if (!ids.length) {
  console.error("No samples found. Run `npm run eval:samples` or add <id>.jpg + <id>.expected.json to eval/samples/.");
  process.exit(1);
}

async function findImage(id: string) {
  for (const ext of [".jpg", ".jpeg", ".png", ".webp"]) {
    try {
      return await readFile(path.join(dir, id + ext));
    } catch {}
  }
  throw new Error(`No image for ${id}`);
}

const built = createExtractor({
  provider,
  model: values.model ?? (process.env.EXTRACT_MODEL || undefined),
  effort,
  timeoutMs: 180_000,
  openrouterApiKey: process.env.OPENROUTER_API_KEY,
  openrouterFallbackModels: (values.fallbacks ?? "").split(",").map((m) => m.trim()).filter(Boolean),
});
const model = values.mock ? "mock" : built.model;
const extractor = values.mock ? new MockExtractor() : built.extractor;

interface SampleResult {
  id: string;
  ok: boolean;
  error?: string;
  ms: number;
  costMicros: number;
  fields: FieldResult[];
  flags: { path: string; code: string; severity: string }[];
}

async function runOne(id: string): Promise<SampleResult> {
  const expected = JSON.parse(await readFile(path.join(dir, `${id}.expected.json`), "utf8")) as Expected;
  const started = Date.now();
  try {
    const image = await prepareImage(await findImage(id));
    const res = await extractor.extract({ data: image, mediaType: "image/jpeg" }, { model, effort });
    const { data, flags: ef } = normalizeExtraction(res.extraction);
    const flags = mergeFlags(ef, validateReceipt(data));
    return {
      id,
      ok: true,
      ms: Date.now() - started,
      costMicros: res.costMicros ?? res.usage.inputTokens * priceIn + res.usage.outputTokens * priceOut,
      fields: scoreSample(expected, data, flags),
      flags: flags.map(({ path, code, severity }) => ({ path, code, severity })),
    };
  } catch (e) {
    const error = e instanceof ExtractError ? `${e.code}: ${e.message}` : String(e);
    return { id, ok: false, error, ms: Date.now() - started, costMicros: 0, fields: scoreSample(expected, null, []), flags: [] };
  }
}

// Small worker pool.
const results: SampleResult[] = [];
const queue = [...ids];
await Promise.all(
  Array.from({ length: Math.max(1, Number(values.concurrency)) }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const r = await runOne(id);
      results.push(r);
      const failed = r.fields.filter((f) => !f.pass);
      const mark = !r.ok ? "✗" : failed.length ? "~" : "✓";
      console.log(`${mark} ${id.padEnd(32)} ${(r.ms / 1000).toFixed(1)}s ${r.error ?? failed.map((f) => `${f.field}: want ${JSON.stringify(f.expected)} got ${JSON.stringify(f.got)}${f.flagged ? " (flagged)" : ""}`).join("; ")}`);
    }
  }),
);
results.sort((a, b) => a.id.localeCompare(b.id));

// ---- summary
const n = results.length;
const valid = results.filter((r) => r.ok).length;
const byField = new Map<string, { pass: number; total: number; silentWrong: number }>();
for (const r of results) {
  for (const f of r.fields) {
    const s = byField.get(f.field) ?? { pass: 0, total: 0, silentWrong: 0 };
    s.total++;
    if (f.pass) s.pass++;
    else if (!f.flagged && r.ok) s.silentWrong++;
    byField.set(f.field, s);
  }
}
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(0)}%` : "n/a");
const totalCost = results.reduce((a, r) => a + r.costMicros, 0) / 1e6;

console.log(`\n${provider} · model ${model} · effort ${effort} · prompt ${EXTRACT_PROMPT_VERSION} · ${n} samples`);
console.log(`Valid results: ${valid}/${n} (${pct(valid, n)})`);
console.log("\nField               accuracy   silently wrong");
for (const [field, s] of [...byField.entries()].sort()) {
  console.log(`${field.padEnd(20)}${`${pct(s.pass, s.total)} (${s.pass}/${s.total})`.padEnd(11)}${s.silentWrong}`);
}
console.log(`\nCost: $${totalCost.toFixed(4)} total, $${(totalCost / Math.max(valid, 1)).toFixed(4)} per successful result`);

const resultsDir = path.join(process.cwd(), "eval", "results");
await mkdir(resultsDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const safeModel = model.replace(/[^a-zA-Z0-9.-]+/g, "_");
const file = path.join(resultsDir, `${stamp}-${EXTRACT_PROMPT_VERSION}-${safeModel}-${effort}.json`);
await writeFile(
  file,
  JSON.stringify({ provider, model, effort, promptVersion: EXTRACT_PROMPT_VERSION, n, valid, totalCostUsd: totalCost, fields: Object.fromEntries(byField), results }, null, 2),
);
console.log(`Saved ${path.relative(process.cwd(), file)}`);

const td = ["total", "invoice_date"].map((f) => byField.get(f)).filter(Boolean) as { pass: number; total: number }[];
const tdRate = td.reduce((a, s) => a + s.pass, 0) / Math.max(1, td.reduce((a, s) => a + s.total, 0));
const pass = valid / n >= GATE_VALID && tdRate >= GATE_TOTAL_DATE;
console.log(pass ? "\nGATES PASSED" : `\nGATES FAILED (valid ≥ ${GATE_VALID * 100}%, total+date ≥ ${GATE_TOTAL_DATE * 100}%)`);
process.exit(pass ? 0 : 1);

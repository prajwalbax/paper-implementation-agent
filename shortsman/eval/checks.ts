import { countWords } from "../lib/presets";
import { maxWordsFor } from "../lib/prompt";
import type { Needle, Sample } from "./samples";

export { maxWordsFor };

export type Check = { name: string; pass: boolean; detail?: string };

// Things the model should never emit, judged on its raw output before our cleanup.
const RAW_PREAMBLE = /^\s*(here(?:'s| is| are)|sure|certainly|of course|summary|in short|tl;?dr|shortened|short version)\b/i;
const RAW_MARKDOWN = /^\s*(#{1,6}\s|[-*•]\s)|\*\*|__|`/m;

const has = (haystack: string, needle: string) => haystack.toLowerCase().includes(needle.toLowerCase());
const describe = (n: Needle) => (Array.isArray(n) ? n.join(" | ") : n);

export function checkOutput(sample: Sample, target: number, raw: string, cleaned: string | null): Check[] {
  const out = cleaned ?? "";
  const words = countWords(out);
  const limit = maxWordsFor(target);

  const checks: Check[] = [
    { name: "non-empty", pass: out.length > 0 },
    { name: "length", pass: words > 0 && words <= limit, detail: `${words}/${limit} words` },
    { name: "no-preamble", pass: !RAW_PREAMBLE.test(raw) },
    { name: "no-markdown", pass: !RAW_MARKDOWN.test(raw) },
  ];

  for (const needle of sample.mustInclude) {
    const options = Array.isArray(needle) ? needle : [needle];
    checks.push({ name: `includes "${describe(needle)}"`, pass: options.some((o) => has(out, o)) });
  }
  for (const banned of sample.mustNotInclude ?? []) {
    checks.push({ name: `excludes "${banned}"`, pass: !has(` ${out} `, banned) });
  }
  return checks;
}

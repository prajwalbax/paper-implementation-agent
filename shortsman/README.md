# Shortsman

**Less blah. More aha.** Paste a long AI answer, pick a size, and get the fewest words that keep its full meaning. No account, nothing stored.

Sizes aren't word counts; the length follows the content. **S** keeps just the essentials (the answer plus any caveat it needs), **M** adds key details, **L** adds useful supporting context. Each has a ceiling that scales with the input (about 25% / 40% / 60% of it, with a small minimum), so a long answer gets a longer S than a short one.

Next.js 16 · TypeScript · Tailwind 4 · Groq (`openai/gpt-oss-120b`, falls back to `-20b`) · Upstash Redis · Umami (optional)

## Run it locally

```bash
npm install
cp .env.example .env.local   # then set GROQ_API_KEY (or GROQ_MOCK=1 to work offline)
npm run dev                  # http://localhost:3000
```

With `GROQ_MOCK=1` (development only) the API returns the first N words instead of calling Groq. Put `[mock:busy]`, `[mock:quota]`, `[mock:fail]` or `[mock:slow]` in the text to preview error states.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run check` | Lint + typecheck + unit tests (run before pushing) |
| `npm test` | Unit/route tests (Vitest) |
| `npm run e2e` | Production build + Playwright tests, desktop and mobile (API mocked in the browser) |
| `npm run eval` | Prompt quality eval against the real Groq API (~18K tokens, ~3 min). Checks each answer keeps required facts and stays under its level's ceiling. Target: ≥18/20 |
| `npm run build` | Production build |

## How a shorten works

```
Browser ── POST /api/shorten {text, preset, regenerate}
  app/api/shorten/route.ts
    1. same-origin check, 16 KB body cap, zod validation (lib/validate.ts)
    2. word ceiling for the chosen level, scaled to the input (wordCeiling in lib/presets.ts)
    3. per-visitor rate limit on a salted IP hash (lib/limits)
    4. per-model token budget under Groq's free tier; skip spent models (lib/limits)
    5. Groq call with timeout, retries and model fallback (lib/provider/groq.ts)
    6. clean up output (lib/postprocess.ts); stricter retry if over the ceiling
    7. not actually shorter? return the original unchanged
    8. record token usage (numbers only), return {output, inWords, outWords}
```

Pasted text is never stored or logged. The prompt lives in `lib/prompt.ts` (versioned; bump `PROMPT_VERSION` and rerun `npm run eval` after any change).

## Configuration

Everything is in `.env.example`. Server-only values (`GROQ_API_KEY`, Upstash, salt) never reach the browser. `NEXT_PUBLIC_*` values are public and inlined at build time. Optional features hide themselves when unset: analytics (`NEXT_PUBLIC_UMAMI_ID`), feedback link (`NEXT_PUBLIC_FEEDBACK_URL`), contact email (`NEXT_PUBLIC_CONTACT_EMAIL`).

Without Upstash, rate limits and budgets fall back to in-memory counters (fine locally, not shared across serverless instances in production).

## Project map

- `app/`: page, privacy page, API route, OG image, robots/sitemap
- `components/`: tool, mascot, scribbles, sections, buttons
- `lib/`: config, prompt, provider, limits, validation, analytics, share card
- `eval/`: prompt eval samples, checks and runner
- `tests/`: Vitest unit and route tests · `e2e/`: Playwright tests

Launching? See [LAUNCH.md](LAUNCH.md).

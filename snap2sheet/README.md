# Snap-to-Sheet

Photo of an Indian receipt or GST invoice → extracted fields → arithmetic and GSTIN checks → review screen → Excel/CSV.

Status: Phases 1–2 (pipeline, validation, review, export, eval harness). Categorisation, share card, analytics, accounts and deploy come next.

## Setup

```bash
npm install
cp .env.example .env.local        # set OPENROUTER_API_KEY and SESSION_SECRET; EXTRACT_MOCK=1 to work offline
docker compose up -d              # Postgres on localhost:5433
npm run db:migrate
npm run dev
```

Extraction runs on OpenRouter by default, using the free vision model `nvidia/nemotron-3.5-super-vl:free` (key from https://openrouter.ai/keys). To use Claude instead, set `EXTRACT_PROVIDER=anthropic` and run `ant auth login` (Claude Console sign-in), or set `ANTHROPIC_API_KEY`.

**Before real users:** free OpenRouter models are run by third-party providers whose data policies vary, and some log prompts. Receipt photos contain names, GSTINs and amounts. Check the model's provider policy on OpenRouter, or switch to a paid model or provider with a no-retention policy, before launch. Free models are also rate limited (about 20 requests a minute, with a daily cap that depends on your OpenRouter credits) and take 10–40 seconds per receipt.

## How it works

| Step | Where |
|---|---|
| Try a sample: three synthetic receipts (restaurant, fuel, inter-state GST invoice) run through the real pipeline from the upload card | `components/UploadCard.tsx`, `public/samples/` |
| Upload: decode-checked, EXIF-rotated, resized to 1568px, metadata stripped | `app/api/receipts/route.ts`, `lib/image.ts` |
| Extraction: vision model with strict JSON-schema output (from the zod schema). OpenRouter (default, fallback models, one retry) or Claude (refusal fallback) | `lib/extract/openrouter.ts`, `lib/extract/claude.ts`, `lib/extract/factory.ts`, `lib/extract/prompt.ts`, `lib/schema.ts` |
| Normalisation: "₹1,23,456/-" → `"123456.00"`; unreadable values become null and get flagged | `lib/validate/index.ts` (`normalizeExtraction`) |
| Validation: items vs subtotal, total reconciliation (±₹1), CGST = SGST, IGST exclusivity, tax vs rate, GSTIN format/state/checksum, date sanity, printed-date cross-check (ambiguous DD/MM, month-first misreads) | `lib/validate/` |
| Review: flagged fields highlighted, re-validated on every edit, confirm blocked by errors unless "save anyway" | `components/ReviewScreen.tsx`, `app/api/receipts/[id]/route.ts` |
| Export: fixed columns, CSV (BOM, formula-injection safe) and XLSX (Receipts + Line Items sheets, totals) | `lib/export/` |
| Retention: images deleted after `IMAGE_RETENTION_HOURS` (24); "Delete now" anytime | `npm run purge`, `GET /api/cron/purge` (Bearer `CRON_SECRET`) |
| Limits: per-visitor daily uploads, monthly spend cap (provider-reported cost, else tokens × price) | `lib/limits.ts` |
| Alerts: at 80% and 100% of the monthly cap, and on config errors (log + optional Slack/Discord webhook) | `lib/alerts.ts` |

Money is never a float in the app. It's a decimal string and `decimal.js` does the arithmetic. Visitors are anonymous, identified by a signed httpOnly cookie, and `visitors.user_id` is ready for when accounts are added.

## Commands

```bash
npm run check        # lint + typecheck + unit tests + route tests (route tests use a separate snap2sheet_test database, skipped if Postgres is down)
npm run e2e          # production build + Playwright (desktop + Pixel 7), mock extractor, needs Postgres
npm run eval         # real extraction over eval/samples, scored; writes eval/results/*.json
npm run eval -- --effort high --only synth-fuel-upi
npm run eval -- --model google/gemma-4-31b-it:free
npm run eval -- --provider anthropic --model claude-haiku-5-5
npm run eval -- --mock   # harness smoke test, no API calls
npm run eval:samples # regenerate the synthetic samples
npm run purge        # delete expired images
```

## Eval set

`eval/samples/<id>.jpg` + `<id>.expected.json` (a partial `ReceiptData` plus an optional `line_items_count`; only the fields present are scored). Six synthetic receipts ship with the repo. Add the 100 real, anonymised receipts the same way. The run reports per-field accuracy, "silently wrong" counts (wrong and not flagged, which is the dangerous case), and cost per result. It exits non-zero below the gates: ≥80% valid results, and ≥90% on total + date. An amount counts as flagged if it has its own flag, or if the receipt has an arithmetic error, since the reviewer must recheck the numbers either way.

First run (2026-12-06, free Nemotron VL, effort low): 6/6 valid, 100% on totals, dates, GSTINs and vendors, 80% on CGST/SGST. Every wrong amount was flagged. $0. 8–30 s per receipt.

## Config

See `.env.example`. Extraction defaults to OpenRouter with `nvidia/nemotron-3.5-super-vl:free` at effort `low`, with `openrouter/free` (OpenRouter picks any free model that supports images + JSON schema) as fallback (`EXTRACT_PROVIDER`, `EXTRACT_MODEL`, `EXTRACT_EFFORT`, `OPENROUTER_FALLBACK_MODELS`). Free models come and go on OpenRouter; check https://openrouter.ai/models for vision models with structured-output support, and compare with `npm run eval -- --model …` before changing the default.

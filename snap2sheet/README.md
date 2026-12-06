# Snap-to-Sheet

Photo of an Indian receipt or GST invoice → extracted fields → arithmetic and GSTIN checks → review screen → Excel/CSV.

Status: Phases 1–2 (pipeline, validation, review, export, eval harness). Categorisation, share card, analytics, accounts and deploy come next.

## Setup

```bash
npm install
cp .env.example .env.local        # set SESSION_SECRET; EXTRACT_MOCK=1 to work without Claude
docker compose up -d              # Postgres on localhost:5433
npm run db:migrate
npm run dev
```

Claude credentials, for real extraction and evals: `ant auth login` (Claude Console sign-in), or set `ANTHROPIC_API_KEY` in `.env.local`.

## How it works

| Step | Where |
|---|---|
| Upload: decode-checked, EXIF-rotated, resized to 1568px, metadata stripped | `app/api/receipts/route.ts`, `lib/image.ts` |
| Extraction: Claude vision with structured output (zod schema), refusal fallback | `lib/extract/claude.ts`, `lib/extract/prompt.ts`, `lib/schema.ts` |
| Normalisation: "₹1,23,456/-" → `"123456.00"`; unreadable values become null and get flagged | `lib/validate/index.ts` (`normalizeExtraction`) |
| Validation: items vs subtotal, total reconciliation (±₹1), CGST = SGST, IGST exclusivity, tax vs rate, GSTIN format/state/checksum, date sanity incl. DD/MM swap hint | `lib/validate/` |
| Review: flagged fields highlighted, re-validated on every edit, confirm blocked by errors unless "save anyway" | `components/ReviewScreen.tsx`, `app/api/receipts/[id]/route.ts` |
| Export: fixed columns, CSV (BOM, formula-injection safe) and XLSX (Receipts + Line Items sheets, totals) | `lib/export/` |
| Retention: images deleted after `IMAGE_RETENTION_HOURS` (24); "Delete now" anytime | `npm run purge`, `GET /api/cron/purge` (Bearer `CRON_SECRET`) |
| Limits: per-visitor daily uploads, monthly spend cap from token usage | `lib/limits.ts` |

Money is never a float in the app. It's a decimal string and `decimal.js` does the arithmetic. Visitors are anonymous, identified by a signed httpOnly cookie, and `visitors.user_id` is ready for when accounts are added.

## Commands

```bash
npm run check        # lint + typecheck + unit tests
npm run e2e          # production build + Playwright (desktop + Pixel 7), mock extractor, needs Postgres
npm run eval         # real extraction over eval/samples, scored; writes eval/results/*.json
npm run eval -- --model claude-haiku-5-5 --effort medium --only synth-fuel-upi
npm run eval -- --mock   # harness smoke test, no API calls
npm run eval:samples # regenerate the synthetic samples
npm run purge        # delete expired images
```

## Eval set

`eval/samples/<id>.jpg` + `<id>.expected.json` (a partial `ReceiptData` plus an optional `line_items_count`; only the fields present are scored). Six synthetic receipts ship with the repo. Add the 100 real, anonymised receipts the same way. The run reports per-field accuracy, "silently wrong" counts (wrong and not flagged, which is the dangerous case), and cost per result. It exits non-zero below the gates: ≥80% valid results, and ≥90% on total + date.

## Config

See `.env.example`. Extraction defaults to `claude-opus-5-5` at effort `low` (`EXTRACT_MODEL`, `EXTRACT_EFFORT`). Compare cheaper models with `npm run eval -- --model …` before changing the default.

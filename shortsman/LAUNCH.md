# Shortsman launch checklist

Everything in the code is done and tested locally. These steps need your accounts, so they're yours. Free tiers are enough for all of them except the domain.

## 1. Accounts and secrets (≈30 min)

- [ ] **Groq**: create a fresh API key at console.groq.com (rotate the one used during development). Check *Settings → Limits* and confirm the free-tier numbers for `openai/gpt-oss-120b` and `-20b` (expected 30 RPM, 1K RPD, 8K TPM, 200K TPD; the docs page was ambiguous). If yours differ, adjust `DAILY_TOKEN_BUDGET_PER_MODEL` / `TPM_BUDGET_PER_MODEL` to ~90% of them.
- [ ] **Groq data controls**: review Groq's [data page](https://console.groq.com/docs/your-data) and your console's data settings; turn on zero data retention if offered. Update `/privacy` if anything differs from what it says.
- [ ] **Upstash**: create a free Redis database; copy the REST URL and token.
- [ ] **Salt**: generate a random `IP_HASH_SALT` (e.g. `openssl rand -hex 32`).
- [ ] **Umami** (optional): create a website in Umami Cloud; copy its website ID.
- [ ] **Feedback form** (optional): make a free Tally form ("What went wrong?" + optional email); copy its URL.
- [ ] **Contact email** (optional): decide which address to publish on `/privacy`.

## 2. GitHub + Vercel (≈20 min)

- [ ] Create a GitHub repo and push. CI (`.github/workflows/shortsman-ci.yml`) runs lint, typecheck, unit tests, build and Playwright on every push that touches `shortsman/`.
- [ ] Import the repo in Vercel with **Root Directory = `shortsman`**.
- [ ] Add environment variables (Production + Preview):

  | Variable | Value |
  |---|---|
  | `GROQ_API_KEY` | new key |
  | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | from Upstash |
  | `IP_HASH_SALT` | random string |
  | `NEXT_PUBLIC_SITE_URL` | `https://shortsman.xyz` (or the Vercel URL until the domain exists) |
  | `NEXT_PUBLIC_UMAMI_ID` | optional |
  | `NEXT_PUBLIC_FEEDBACK_URL` | optional |
  | `NEXT_PUBLIC_CONTACT_EMAIL` | optional |

  Leave `GROQ_MOCK` unset (it's ignored in production anyway).
- [ ] Note: Vercel's Hobby plan is meant for non-commercial use. Fine for validation; move to Pro (or another host) before monetizing.

## 3. Pre-launch checks on the live URL (≈20 min)

- [ ] Shorten a real AI answer at S, M and L; Copy works; Regenerate gives a different phrasing.
- [ ] Phone check: paste from another app, shorten, copy, share card.
- [ ] In Vercel → Logs, confirm requests show **no pasted text**.
- [ ] In Upstash → Data Browser, you see `rl:` and `tok:` keys (hashes and numbers only).
- [ ] Hit Shorten 6× within a minute: the 6th shows "Easy, speedster…".
- [ ] Umami dashboard shows `shorten_click` / `shorten_success` events with no text in them.
- [ ] Paste the URL into a Slack/X/Discord draft: the OG preview card shows.
- [ ] Optional: rerun `npm run eval` with the production key to confirm ≥18/20.

## 4. Domain (optional, ~$1–10/yr, price unverified)

- [ ] Buy `shortsman.xyz`, add it in Vercel → Domains, update `NEXT_PUBLIC_SITE_URL`, redeploy.

## 5. Launch posts

Three faceless 15–30 s vertical videos (screen recording + captions, no voice needed). Use a real long AI answer each time and show the live result. Never fake an output.

**Video 1: "ChatGPT wrote me an essay"** (developers)
1. (0–4s) Caption: *"I asked how to undo a git commit."* Scroll a long AI answer.
2. (4–9s) Caption: *"It wrote 160 words."* Copy → paste into Shortsman.
3. (9–14s) Tap **L**, tap **Shorten it**, mascot snips.
4. (14–20s) Result appears; caption: *"Command + the caveat. That's it."*
5. (20–25s) End card: *Long answers? Put them in Shorts. shortsman.xyz*

**Video 2: "Study notes speedrun"** (students)
1. A long textbook-style explanation (photosynthesis, mitosis…).
2. Shrink it with **S**, then **M**, then **L**, showing the shorts grow on the size bar.
3. Caption: *"Pick your size."* End card.

**Video 3: "Before/after"** (everyone)
1. Split screen: left the long answer scrolling, right the share card.
2. Caption: *"123 words → 15 words. Same meaning."* End card.

Post 3×/week across TikTok, YouTube Shorts and Reels. Also share before/after cards on X and relevant subreddits (read each sub's self-promotion rules first). After week 3: Product Hunt, There's An AI For That.

## 6. What to watch (first 2 weeks)

These thresholds are hypotheses to test, not industry benchmarks.

| Metric | From | Hypothesis |
|---|---|---|
| Visitor → first shorten | pageviews vs `shorten_click` | ≥ 25% |
| Successful shortens | `shorten_success` / `shorten_click` | ≥ 95% |
| Copy after success | `copy_click` / `shorten_success` | ≥ 40% |
| 👍 share | `feedback` up / all votes | ≥ 70% |
| Returning users | `shorten_success` with `returning=true` | ≥ 10% |
| Quota-exhausted days | `shorten_error` code `QUOTA` | signal to move to Groq's paid tier (~$0.12 per 1K shortens) |

**Decision rule after two weeks live:** if conversion and copy rates meet the hypotheses, buy the domain (if not yet), move to the paid Groq tier, and plan v2. If not, talk to 5 users and iterate on presets and positioning.

## Known follow-ups

- 16 moderate `npm audit` warnings in dependencies: review before or soon after launch.
- OG image uses the renderer's default font; load the Bricolage font file for an on-brand headline.
- Unverified: whether Groq counts `max_completion_tokens` (1024) rather than actual usage against TPM. Watch the `x-ratelimit-remaining-tokens` header after launch.

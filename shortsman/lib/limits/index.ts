import "server-only";
import { createHash } from "node:crypto";
import { getServerConfig } from "../config";
import { MemoryStore, UpstashStore, type CounterStore } from "./store";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

export type LimitsConfig = {
  perMin: number;
  perDay: number;
  dailyTokenBudget: number;
  minuteTokenBudget: number;
};

export type Blocked = { ok: false; retryAfter: number };

/**
 * Rough pre-call cost: ~4 chars per token for the input, ~600 for the system prompt and reasoning,
 * plus ~1.4 tokens per word of the longest answer allowed.
 */
export function estimateTokens(text: string, ceilingWords = 0): number {
  return Math.ceil(text.length / 4) + 600 + Math.ceil(ceilingWords * 1.4);
}

export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

/**
 * Fixed-window counters for two things:
 * - per-visitor request limits (keyed by a salted IP hash; the raw IP is never stored)
 * - per-model token budgets kept under Groq's free-tier TPM/TPD, so we stop before Groq does
 */
export class Limits {
  constructor(
    private store: CounterStore,
    private cfg: LimitsConfig,
    private now: () => number = Date.now,
  ) {}

  async checkRate(ipHash: string): Promise<{ ok: true } | Blocked> {
    const t = this.now();
    const minuteKey = `rl:m:${ipHash}:${minute(t)}`;
    const dayKey = `rl:d:${ipHash}:${day(t)}`;

    // Only allowed requests count, so waiting out a block doesn't eat the daily allowance.
    // (Check-then-increment can let a burst slip slightly over; fine for abuse prevention.)
    const [perMin, perDay] = await this.store.get([minuteKey, dayKey]);
    if (perDay >= this.cfg.perDay) return { ok: false, retryAfter: secondsUntilMidnight(t) };
    if (perMin >= this.cfg.perMin) return { ok: false, retryAfter: secondsUntilNextMinute(t) };

    await this.store.incr([
      { key: minuteKey, by: 1, ttlSec: 60 },
      { key: dayKey, by: 1, ttlSec: 86_400 },
    ]);
    return { ok: true };
  }

  /** Models (in preference order) with room for a request of `estimate` tokens. */
  async availableModels(models: string[], estimate: number): Promise<{ ok: true; models: string[] } | Blocked> {
    const t = this.now();
    const keys = models.flatMap((m) => [dayKey(m, t), minuteKey(m, t)]);
    const used = await this.store.get(keys);

    const available: string[] = [];
    let onlyMinuteBlocked = true;
    models.forEach((model, i) => {
      const dayOk = used[i * 2] + estimate <= this.cfg.dailyTokenBudget;
      const minuteOk = used[i * 2 + 1] + estimate <= this.cfg.minuteTokenBudget;
      if (dayOk && minuteOk) available.push(model);
      if (!dayOk) onlyMinuteBlocked = false;
    });

    if (available.length > 0) return { ok: true, models: available };
    return {
      ok: false,
      retryAfter: onlyMinuteBlocked ? secondsUntilNextMinute(t) : secondsUntilMidnight(t),
    };
  }

  async recordUsage(model: string, tokens: number): Promise<void> {
    if (tokens <= 0) return;
    const t = this.now();
    await this.store.incr([
      { key: dayKey(model, t), by: tokens, ttlSec: 90_000 },
      { key: minuteKey(model, t), by: tokens, ttlSec: 120 },
    ]);
  }
}

const minute = (t: number) => Math.floor(t / MINUTE_MS);
// Groq's daily limits are assumed to reset at UTC midnight.
const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const dayKey = (model: string, t: number) => `tok:d:${model}:${day(t)}`;
const minuteKey = (model: string, t: number) => `tok:m:${model}:${minute(t)}`;
const secondsUntilNextMinute = (t: number) => Math.ceil((MINUTE_MS - (t % MINUTE_MS)) / 1000);
const secondsUntilMidnight = (t: number) => Math.ceil((DAY_MS - (t % DAY_MS)) / 1000);

let cached: { limits: Limits; salt: string } | undefined;

export function getLimits(): { limits: Limits; salt: string } {
  if (cached) return cached;
  const config = getServerConfig();
  const isProd = process.env.NODE_ENV === "production";

  let store: CounterStore;
  if (config.UPSTASH_REDIS_REST_URL && config.UPSTASH_REDIS_REST_TOKEN) {
    store = new UpstashStore(config.UPSTASH_REDIS_REST_URL, config.UPSTASH_REDIS_REST_TOKEN);
  } else {
    if (isProd) console.warn("[limits] Upstash not configured; using per-instance memory counters.");
    store = new MemoryStore();
  }

  if (!config.IP_HASH_SALT && isProd) console.warn("[limits] IP_HASH_SALT not set; using a default salt.");

  cached = {
    salt: config.IP_HASH_SALT || "shortsman-dev-salt",
    limits: new Limits(store, {
      perMin: config.RATE_LIMIT_PER_MIN,
      perDay: config.RATE_LIMIT_PER_DAY,
      dailyTokenBudget: config.DAILY_TOKEN_BUDGET_PER_MODEL,
      minuteTokenBudget: config.TPM_BUDGET_PER_MODEL,
    }),
  };
  return cached;
}

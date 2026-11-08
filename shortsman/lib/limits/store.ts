import "server-only";
import { Redis } from "@upstash/redis";

/** Expiring counters: all the rate limiter and token budget need. */
export interface CounterStore {
  /** Adds `by` to each key (setting its TTL) and returns the new totals in order. */
  incr(entries: { key: string; by: number; ttlSec: number }[]): Promise<number[]>;
  get(keys: string[]): Promise<number[]>;
}

export class UpstashStore implements CounterStore {
  private redis: Redis;

  constructor(url: string, token: string) {
    this.redis = new Redis({ url, token });
  }

  async incr(entries: { key: string; by: number; ttlSec: number }[]): Promise<number[]> {
    const p = this.redis.pipeline();
    for (const { key, by, ttlSec } of entries) {
      p.incrby(key, by);
      p.expire(key, ttlSec);
    }
    const results = (await p.exec()) as number[];
    return entries.map((_, i) => Number(results[i * 2]));
  }

  async get(keys: string[]): Promise<number[]> {
    if (keys.length === 0) return [];
    const values = await this.redis.mget<(number | string | null)[]>(...keys);
    return values.map((v) => Number(v ?? 0));
  }
}

/** Single-process fallback for local dev and tests. Not shared across serverless instances. */
export class MemoryStore implements CounterStore {
  private data = new Map<string, { value: number; expiresAt: number }>();

  constructor(private now: () => number = Date.now) {}

  async incr(entries: { key: string; by: number; ttlSec: number }[]): Promise<number[]> {
    return entries.map(({ key, by, ttlSec }) => {
      const value = this.read(key) + by;
      this.data.set(key, { value, expiresAt: this.now() + ttlSec * 1000 });
      return value;
    });
  }

  async get(keys: string[]): Promise<number[]> {
    return keys.map((k) => this.read(k));
  }

  private read(key: string): number {
    const entry = this.data.get(key);
    if (!entry) return 0;
    if (entry.expiresAt <= this.now()) {
      this.data.delete(key);
      return 0;
    }
    return entry.value;
  }
}

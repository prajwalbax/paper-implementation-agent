import "server-only";
import { and, eq, lt, sql } from "drizzle-orm";
import { sendAlert, spendLevel } from "./alerts";
import { getServerConfig } from "./config";
import { getDb, schema } from "./db";

export type LimitResult = { ok: true } | { ok: false; reason: "daily_uploads" | "monthly_budget" };

const today = () => new Date().toISOString().slice(0, 10);
export const thisMonth = () => new Date().toISOString().slice(0, 7);

/**
 * Reserves one upload for the visitor and checks the global monthly spend cap.
 * The counter is incremented atomically; if that takes it past the limit we roll it back.
 */
export async function reserveUpload(visitorId: string): Promise<LimitResult> {
  const cfg = getServerConfig();
  const db = getDb();

  const [spend] = await db.select().from(schema.spendMonthly).where(eq(schema.spendMonthly.month, thisMonth()));
  if (spend && spend.costMicros >= cfg.MONTHLY_SPEND_CAP_USD * 1_000_000) {
    console.error(`[limits] monthly spend cap reached: ${spend.costMicros / 1e6} USD`);
    return { ok: false, reason: "monthly_budget" };
  }

  const day = today();
  const [row] = await db
    .insert(schema.usageDaily)
    .values({ visitorId, day, uploads: 1 })
    .onConflictDoUpdate({
      target: [schema.usageDaily.visitorId, schema.usageDaily.day],
      set: { uploads: sql`${schema.usageDaily.uploads} + 1` },
    })
    .returning({ uploads: schema.usageDaily.uploads });

  if (row.uploads > cfg.UPLOADS_PER_DAY_ANON) {
    await releaseUpload(visitorId);
    return { ok: false, reason: "daily_uploads" };
  }
  return { ok: true };
}

/** Give the slot back (e.g. the image was unreadable before any API spend). */
export async function releaseUpload(visitorId: string) {
  await getDb()
    .update(schema.usageDaily)
    .set({ uploads: sql`greatest(${schema.usageDaily.uploads} - 1, 0)` })
    .where(and(eq(schema.usageDaily.visitorId, visitorId), eq(schema.usageDaily.day, today())));
}

export async function recordSpend(costMicros: number) {
  const cfg = getServerConfig();
  const db = getDb();
  const month = thisMonth();
  const [row] = await db
    .insert(schema.spendMonthly)
    .values({ month, costMicros, extractions: 1 })
    .onConflictDoUpdate({
      target: schema.spendMonthly.month,
      set: {
        costMicros: sql`${schema.spendMonthly.costMicros} + ${costMicros}`,
        extractions: sql`${schema.spendMonthly.extractions} + 1`,
      },
    })
    .returning();

  const level = spendLevel(row.costMicros, cfg.MONTHLY_SPEND_CAP_USD);
  if (level > row.alertLevel) {
    // Conditional update so concurrent requests send each alert only once.
    const claimed = await db
      .update(schema.spendMonthly)
      .set({ alertLevel: level })
      .where(and(eq(schema.spendMonthly.month, month), lt(schema.spendMonthly.alertLevel, level)))
      .returning({ month: schema.spendMonthly.month });
    if (claimed.length) {
      const spent = (row.costMicros / 1e6).toFixed(2);
      await sendAlert(
        level === 100 ? "spend_100" : "spend_80",
        level === 100
          ? `Monthly spend cap reached: $${spent} of $${cfg.MONTHLY_SPEND_CAP_USD}. New uploads are paused until next month or a higher MONTHLY_SPEND_CAP_USD.`
          : `Monthly spend at 80% of cap: $${spent} of $${cfg.MONTHLY_SPEND_CAP_USD} after ${row.extractions} extractions.`,
      );
    }
  }
}

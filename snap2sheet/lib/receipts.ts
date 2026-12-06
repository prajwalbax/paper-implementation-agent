import "server-only";
import { and, desc, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { getServerConfig } from "./config";
import { getDb, schema } from "./db";
import type { ReceiptRow } from "./db/schema";
import type { Flag, ReceiptData } from "./schema";
import { getImageStore } from "./storage";
import { mergeFlags, validateReceipt } from "./validate";

export type { ReceiptRow };

/** What the client sees. Never includes raw model output or cost internals. */
export interface ReceiptView {
  id: string;
  status: "draft" | "confirmed";
  data: ReceiptData;
  flags: Flag[];
  hasImage: boolean;
  imageExpiresAt: string | null;
  createdAt: string;
  confirmedAt: string | null;
}

export function toView(r: ReceiptRow): ReceiptView {
  const hasImage = !!r.imageKey && !r.imageDeletedAt;
  const retentionMs = getServerConfig().IMAGE_RETENTION_HOURS * 3_600_000;
  return {
    id: r.id,
    status: r.status,
    data: r.data,
    flags: r.flags,
    hasImage,
    imageExpiresAt: hasImage ? new Date(r.createdAt.getTime() + retentionMs).toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    confirmedAt: r.confirmedAt?.toISOString() ?? null,
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function getOwnedReceipt(id: string, visitorId: string | null): Promise<ReceiptRow | null> {
  if (!visitorId || !UUID_RE.test(id)) return null;
  const [row] = await getDb()
    .select()
    .from(schema.receipts)
    .where(and(eq(schema.receipts.id, id), eq(schema.receipts.visitorId, visitorId)));
  return row ?? null;
}

export async function listReceipts(visitorId: string, opts: { ids?: string[]; status?: "confirmed" } = {}) {
  const conds = [eq(schema.receipts.visitorId, visitorId)];
  if (opts.ids?.length) conds.push(inArray(schema.receipts.id, opts.ids.filter((i) => UUID_RE.test(i))));
  if (opts.status) conds.push(eq(schema.receipts.status, opts.status));
  return getDb()
    .select()
    .from(schema.receipts)
    .where(and(...conds))
    .orderBy(desc(schema.receipts.createdAt))
    .limit(500);
}

function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), obj);
}

/**
 * Extraction-time flags (unreadable value, low confidence) are about what the model saw; once the
 * user edits that field they no longer apply. Rule flags are recomputed from scratch every time.
 */
export function remainingExtractionFlags(flags: Flag[], before: ReceiptData, after: ReceiptData): Flag[] {
  const itemsChanged = before.line_items.length !== after.line_items.length;
  return flags.filter((f) => {
    if (f.path.startsWith("line_items.") && itemsChanged) return false;
    return JSON.stringify(getPath(before, f.path)) === JSON.stringify(getPath(after, f.path));
  });
}

export function computeFlags(data: ReceiptData, extractionFlags: Flag[]): Flag[] {
  return mergeFlags(extractionFlags, validateReceipt(data));
}

export async function updateReceipt(row: ReceiptRow, data: ReceiptData, confirm: boolean): Promise<ReceiptRow> {
  const extractionFlags = remainingExtractionFlags(row.extractionFlags, row.data, data);
  const flags = computeFlags(data, extractionFlags);
  const now = new Date();
  const [updated] = await getDb()
    .update(schema.receipts)
    .set({
      data,
      flags,
      extractionFlags,
      updatedAt: now,
      ...(confirm ? { status: "confirmed" as const, confirmedAt: row.confirmedAt ?? now } : {}),
    })
    .where(eq(schema.receipts.id, row.id))
    .returning();
  return updated;
}

export async function deleteReceipt(row: ReceiptRow) {
  if (row.imageKey) await getImageStore().delete(row.imageKey);
  await getDb().delete(schema.receipts).where(eq(schema.receipts.id, row.id));
}

export async function deleteImageNow(row: ReceiptRow) {
  if (row.imageKey) await getImageStore().delete(row.imageKey);
  await getDb().update(schema.receipts).set({ imageDeletedAt: new Date() }).where(eq(schema.receipts.id, row.id));
}

/** Deletes stored images older than the retention window. Returns how many were removed. */
export async function purgeExpiredImages(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - getServerConfig().IMAGE_RETENTION_HOURS * 3_600_000);
  const db = getDb();
  const rows = await db
    .select({ id: schema.receipts.id, imageKey: schema.receipts.imageKey })
    .from(schema.receipts)
    .where(and(lt(schema.receipts.createdAt, cutoff), isNull(schema.receipts.imageDeletedAt), isNotNull(schema.receipts.imageKey)));
  const store = getImageStore();
  for (const r of rows) {
    await store.delete(r.imageKey!);
    await db.update(schema.receipts).set({ imageDeletedAt: now }).where(eq(schema.receipts.id, r.id));
  }
  return rows.length;
}

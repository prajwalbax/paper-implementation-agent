import { bigint, date, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Extraction, Flag, ReceiptData } from "../schema";

export const visitors = pgTable("visitors", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Set when accounts arrive (Phase 3+); anonymous visitors keep null.
  userId: text("user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const receipts = pgTable(
  "receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    visitorId: uuid("visitor_id")
      .notNull()
      .references(() => visitors.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["draft", "confirmed"] }).notNull().default("draft"),
    imageKey: text("image_key"),
    imageDeletedAt: timestamp("image_deleted_at", { withTimezone: true }),
    /** Raw model output, kept for debugging and eval comparisons. */
    extracted: jsonb("extracted").$type<Extraction>().notNull(),
    /** Current values, edited by the user. */
    data: jsonb("data").$type<ReceiptData>().notNull(),
    flags: jsonb("flags").$type<Flag[]>().notNull(),
    /** Flags from extraction (unreadable values, low confidence) that clear once the user edits that field. */
    extractionFlags: jsonb("extraction_flags").$type<Flag[]>().notNull().default([]),
    promptVersion: text("prompt_version").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costMicros: integer("cost_micros").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [index("receipts_visitor_idx").on(t.visitorId, t.createdAt), index("receipts_image_idx").on(t.createdAt)],
);

export const usageDaily = pgTable(
  "usage_daily",
  {
    visitorId: uuid("visitor_id").notNull(),
    day: date("day").notNull(),
    uploads: integer("uploads").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.visitorId, t.day] })],
);

export const spendMonthly = pgTable("spend_monthly", {
  /** "YYYY-MM" */
  month: text("month").primaryKey(),
  costMicros: bigint("cost_micros", { mode: "number" }).notNull().default(0),
  extractions: integer("extractions").notNull().default(0),
  /** Highest spend alert already sent this month: 0, 80 or 100 (% of cap). */
  alertLevel: integer("alert_level").notNull().default(0),
});

export type ReceiptRow = typeof receipts.$inferSelect;

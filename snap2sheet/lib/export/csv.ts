import { ITEM_COLUMNS, itemRows, RECEIPT_COLUMNS, type Column, type ExportReceipt } from "./columns";

/** Text starting with these is treated as a formula by Excel/Sheets (CSV injection). */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: string | null, kind: Column<unknown>["kind"]): string {
  if (value == null) return "";
  let v = value;
  if (kind === "text" && FORMULA_START.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function toCsv<T>(columns: Column<T>[], rows: T[]): string {
  const lines = [columns.map((c) => cell(c.header, "text")).join(",")];
  for (const row of rows) lines.push(columns.map((c) => cell(c.get(row), c.kind)).join(","));
  // BOM so Excel opens UTF-8 (₹, Hindi vendor names) correctly; CRLF per RFC 4180.
  return `﻿${lines.join("\r\n")}\r\n`;
}

export const receiptsCsv = (receipts: ExportReceipt[]) => toCsv(RECEIPT_COLUMNS, receipts);
export const lineItemsCsv = (receipts: ExportReceipt[]) => toCsv(ITEM_COLUMNS, itemRows(receipts));

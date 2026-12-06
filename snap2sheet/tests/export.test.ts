import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { RECEIPT_COLUMNS } from "@/lib/export/columns";
import { lineItemsCsv, receiptsCsv } from "@/lib/export/csv";
import { receiptsXlsx } from "@/lib/export/xlsx";
import { goodReceipt } from "./fixtures";

const rec = (over = {}) => ({ id: "r1", status: "confirmed", data: goodReceipt(over), flags: [] });

describe("CSV export", () => {
  it("has a BOM, fixed headers and CRLF rows", () => {
    const csv = receiptsCsv([rec()]);
    expect(csv.startsWith("﻿")).toBe(true);
    const [header, row] = csv.slice(1).split("\r\n");
    expect(header).toBe(RECEIPT_COLUMNS.map((c) => c.header).join(","));
    expect(row).toContain("2026-11-20,Sharma Electronics,27AAPFU0939F1ZV,INV-1042");
    expect(row).toContain("1770.00");
  });

  it("quotes commas and neutralises formula injection in text", () => {
    const csv = receiptsCsv([rec({ vendor_name: '=HYPERLINK("x"), Inc' })]);
    expect(csv).toContain(`"'=HYPERLINK(""x""), Inc"`);
  });

  it("keeps negative amounts as numbers", () => {
    expect(receiptsCsv([rec({ round_off: "-0.40" })])).toContain(",-0.40,");
  });

  it("exports one row per line item", () => {
    const lines = lineItemsCsv([rec(), rec()]).trim().split("\r\n");
    expect(lines).toHaveLength(1 + 4);
    expect(lines[1]).toContain("USB-C cable");
  });
});

describe("XLSX export", () => {
  it("writes two sheets with numeric money, real dates and totals", async () => {
    const buf = await receiptsXlsx([rec(), rec({ total: "100.00" })]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Receipts")!;
    expect(ws.getRow(1).getCell(1).value).toBe("Date");
    expect(ws.getRow(2).getCell(1).value).toBeInstanceOf(Date);
    const totalCol = RECEIPT_COLUMNS.findIndex((c) => c.header === "Total") + 1;
    expect(ws.getRow(2).getCell(totalCol).value).toBe(1770);
    expect(ws.getRow(4).getCell(totalCol).value).toMatchObject({ formula: expect.stringContaining("SUM(") });
    expect(wb.getWorksheet("Line Items")!.rowCount).toBe(1 + 4 + 1);
  });
});

import ExcelJS from "exceljs";
import { ITEM_COLUMNS, itemRows, RECEIPT_COLUMNS, type Column, type ExportReceipt } from "./columns";

const MONEY_FMT = '"₹"#,##,##0.00;-"₹"#,##,##0.00';

function toCellValue(v: string | null, kind: Column<unknown>["kind"]): ExcelJS.CellValue {
  if (v == null) return null;
  if (kind === "money" || kind === "number") return Number(v); // ≤ 2dp money is exact enough as a double for display/sums
  if (kind === "date") {
    const [y, m, d] = v.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  return v;
}

function addSheet<T>(wb: ExcelJS.Workbook, name: string, columns: Column<T>[], rows: T[], totalsFor: string[] = []) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, width: c.width }));
  for (const row of rows) ws.addRow(columns.map((c) => toCellValue(c.get(row), c.kind)));

  columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.kind === "money") col.numFmt = MONEY_FMT;
    if (c.kind === "date") col.numFmt = "dd-mmm-yyyy";
  });
  const header = ws.getRow(1);
  header.font = { bold: true };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF3EA" } };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  if (rows.length && totalsFor.length) {
    const last = rows.length + 1;
    const totals = ws.addRow([]);
    totals.getCell(1).value = "Total";
    totals.font = { bold: true };
    columns.forEach((c, i) => {
      if (!totalsFor.includes(c.header)) return;
      const letter = ws.getColumn(i + 1).letter;
      totals.getCell(i + 1).value = { formula: `SUM(${letter}2:${letter}${last})` };
    });
  }
  return ws;
}

export async function receiptsXlsx(receipts: ExportReceipt[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Snap-to-Sheet";
  wb.created = new Date();
  addSheet(wb, "Receipts", RECEIPT_COLUMNS, receipts, ["Taxable Value", "Discount", "CGST", "SGST", "IGST", "Cess", "Round Off", "Total"]);
  addSheet(wb, "Line Items", ITEM_COLUMNS, itemRows(receipts), ["Amount"]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

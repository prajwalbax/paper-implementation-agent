import { lineItemsCsv, receiptsCsv } from "@/lib/export/csv";
import { receiptsXlsx } from "@/lib/export/xlsx";
import { jsonError } from "@/lib/http";
import { listReceipts } from "@/lib/receipts";
import { getVisitorId } from "@/lib/visitor";

export const runtime = "nodejs";

/**
 * GET /api/export?format=csv|xlsx[&ids=a,b][&sheet=items]
 * Without ids: all confirmed receipts for this visitor. With ids: those receipts (draft or confirmed).
 */
export async function GET(req: Request) {
  const visitorId = await getVisitorId();
  if (!visitorId) return jsonError(404, "nothing", "No receipts to export yet.");
  const url = new URL(req.url);
  const format = url.searchParams.get("format") ?? "xlsx";
  const ids = url.searchParams.get("ids")?.split(",").filter(Boolean);
  const rows = await listReceipts(visitorId, ids?.length ? { ids } : { status: "confirmed" });
  if (!rows.length) return jsonError(404, "nothing", "No receipts to export yet.");

  // Oldest first reads better in a ledger.
  const receipts = rows
    .map((r) => ({ id: r.id, status: r.status, data: r.data, flags: r.flags }))
    .sort((a, b) => (a.data.invoice_date ?? "").localeCompare(b.data.invoice_date ?? ""));
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    const items = url.searchParams.get("sheet") === "items";
    return new Response(items ? lineItemsCsv(receipts) : receiptsCsv(receipts), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="snap2sheet-${items ? "items" : "receipts"}-${stamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (format === "xlsx") {
    return new Response(new Uint8Array(await receiptsXlsx(receipts)), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="snap2sheet-${stamp}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return jsonError(400, "bad_format", "format must be csv or xlsx");
}

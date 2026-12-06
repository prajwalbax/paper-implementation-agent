import type { Flag, LineItem, ReceiptData } from "../schema";

export interface ExportReceipt {
  id: string;
  status: string;
  data: ReceiptData;
  flags: Flag[];
}

type Kind = "text" | "money" | "number" | "date";
export interface Column<T> {
  header: string;
  kind: Kind;
  width: number;
  get: (row: T) => string | null;
}

const flagSummary = (flags: Flag[]) =>
  flags
    .filter((f) => f.code !== "low_confidence")
    .map((f) => f.message)
    .join(" | ") || null;

/** Fixed layout. Change it deliberately: people build pivot tables and imports on top of these headers. */
export const RECEIPT_COLUMNS: Column<ExportReceipt>[] = [
  { header: "Date", kind: "date", width: 12, get: (r) => r.data.invoice_date },
  { header: "Vendor", kind: "text", width: 28, get: (r) => r.data.vendor_name },
  { header: "Vendor GSTIN", kind: "text", width: 18, get: (r) => r.data.vendor_gstin },
  { header: "Invoice No", kind: "text", width: 16, get: (r) => r.data.invoice_number },
  { header: "Document Type", kind: "text", width: 14, get: (r) => r.data.document_type },
  { header: "Taxable Value", kind: "money", width: 14, get: (r) => r.data.subtotal },
  { header: "Discount", kind: "money", width: 11, get: (r) => r.data.discount },
  { header: "CGST", kind: "money", width: 11, get: (r) => r.data.cgst },
  { header: "SGST", kind: "money", width: 11, get: (r) => r.data.sgst },
  { header: "IGST", kind: "money", width: 11, get: (r) => r.data.igst },
  { header: "Cess", kind: "money", width: 10, get: (r) => r.data.cess },
  { header: "Round Off", kind: "money", width: 10, get: (r) => r.data.round_off },
  { header: "Total", kind: "money", width: 14, get: (r) => r.data.total },
  { header: "Currency", kind: "text", width: 9, get: (r) => r.data.currency },
  { header: "Payment Mode", kind: "text", width: 13, get: (r) => r.data.payment_mode },
  { header: "Place of Supply", kind: "text", width: 16, get: (r) => r.data.place_of_supply },
  { header: "Buyer GSTIN", kind: "text", width: 18, get: (r) => r.data.buyer_gstin },
  { header: "Status", kind: "text", width: 10, get: (r) => r.status },
  { header: "Open Issues", kind: "text", width: 40, get: (r) => flagSummary(r.flags) },
];

export type ItemRow = { receipt: ExportReceipt; item: LineItem };

export const ITEM_COLUMNS: Column<ItemRow>[] = [
  { header: "Date", kind: "date", width: 12, get: (r) => r.receipt.data.invoice_date },
  { header: "Vendor", kind: "text", width: 28, get: (r) => r.receipt.data.vendor_name },
  { header: "Invoice No", kind: "text", width: 16, get: (r) => r.receipt.data.invoice_number },
  { header: "Description", kind: "text", width: 34, get: (r) => r.item.description },
  { header: "HSN/SAC", kind: "text", width: 10, get: (r) => r.item.hsn_sac },
  { header: "Qty", kind: "number", width: 7, get: (r) => r.item.quantity },
  { header: "Unit Price", kind: "money", width: 12, get: (r) => r.item.unit_price },
  { header: "Amount", kind: "money", width: 12, get: (r) => r.item.amount },
  { header: "GST %", kind: "number", width: 7, get: (r) => r.item.gst_rate },
];

export const itemRows = (receipts: ExportReceipt[]): ItemRow[] =>
  receipts.flatMap((receipt) => receipt.data.line_items.map((item) => ({ receipt, item })));

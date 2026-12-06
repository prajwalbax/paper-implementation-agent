import { z } from "zod";

/*
 * Two shapes:
 *  - ExtractionSchema: what the model must return (structured output). Kept to plain strings,
 *    nullables and enums so it compiles to a JSON schema the API accepts without fuss.
 *  - ReceiptData: the normalised form the app stores, validates, edits and exports. Money is a
 *    canonical decimal string ("1234.50"), never a float.
 */

const nullableString = z.string().nullable();
const confidence = z.enum(["low", "medium", "high"]);

export const DOCUMENT_TYPES = ["receipt", "tax_invoice", "bill_of_supply", "other", "not_a_receipt"] as const;
export const PAYMENT_MODES = ["cash", "card", "upi", "netbanking", "wallet", "credit", "other"] as const;

export const ExtractionLineItemSchema = z.object({
  description: z.string().describe("Item name as printed"),
  hsn_sac: nullableString.describe("HSN or SAC code if printed"),
  quantity: nullableString.describe("Quantity as a number, e.g. '2' or '1.5'"),
  unit_price: nullableString.describe("Price per unit in rupees, digits only, e.g. '120.00'"),
  amount: nullableString.describe("Line amount in rupees, digits only, e.g. '240.00'"),
  gst_rate: nullableString.describe("Total GST rate in percent for this line, e.g. '18' (CGST+SGST combined)"),
});

export const ExtractionSchema = z.object({
  document_type: z.enum(DOCUMENT_TYPES),
  vendor_name: nullableString,
  vendor_gstin: nullableString.describe("15-character GSTIN of the seller, exactly as printed"),
  buyer_gstin: nullableString,
  invoice_number: nullableString,
  invoice_date: nullableString.describe("Invoice date as YYYY-MM-DD. Indian receipts print DD/MM/YYYY."),
  date_as_printed: nullableString.describe("The date exactly as printed on the document"),
  currency: z.string().describe("ISO currency code, usually INR"),
  place_of_supply: nullableString,
  line_items: z.array(ExtractionLineItemSchema),
  subtotal: nullableString.describe("Taxable value / subtotal before taxes"),
  discount: nullableString,
  cgst: nullableString,
  sgst: nullableString.describe("SGST or UTGST amount"),
  igst: nullableString,
  cess: nullableString,
  round_off: nullableString.describe("Rounding adjustment, negative if subtracted, e.g. '-0.40'"),
  total: nullableString.describe("Grand total payable"),
  payment_mode: z.enum(PAYMENT_MODES).nullable(),
  confidence: z.object({
    vendor_name: confidence,
    invoice_date: confidence,
    total: confidence,
    taxes: confidence,
  }),
  notes: nullableString.describe("Anything unreadable, cut off, or ambiguous on the document"),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

// ---------- normalised app shape ----------

export const MONEY_RE = /^-?\d+(\.\d{1,2})?$/;
const money = z.string().regex(MONEY_RE, "Enter an amount like 1234.50").nullable();
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .nullable();
const decimalNum = z.string().regex(/^\d+(\.\d+)?$/, "Enter a number").nullable();

export const LineItemSchema = z.object({
  description: z.string().max(300),
  hsn_sac: z.string().max(20).nullable(),
  quantity: decimalNum,
  unit_price: money,
  amount: money,
  gst_rate: decimalNum,
});
export type LineItem = z.infer<typeof LineItemSchema>;

export const ReceiptDataSchema = z.object({
  document_type: z.enum(DOCUMENT_TYPES),
  vendor_name: z.string().max(200).nullable(),
  vendor_gstin: z.string().max(20).nullable(),
  buyer_gstin: z.string().max(20).nullable(),
  invoice_number: z.string().max(100).nullable(),
  invoice_date: isoDate,
  currency: z.string().length(3),
  place_of_supply: z.string().max(100).nullable(),
  line_items: z.array(LineItemSchema).max(200),
  subtotal: money,
  discount: money,
  cgst: money,
  sgst: money,
  igst: money,
  cess: money,
  round_off: money,
  total: money,
  payment_mode: z.enum(PAYMENT_MODES).nullable(),
});
export type ReceiptData = z.infer<typeof ReceiptDataSchema>;

export const MONEY_FIELDS = ["subtotal", "discount", "cgst", "sgst", "igst", "cess", "round_off", "total"] as const;
export type MoneyField = (typeof MONEY_FIELDS)[number];

export type Severity = "error" | "warn";
export interface Flag {
  /** Field path, e.g. "total", "vendor_gstin", "line_items.2.amount", or "" for the whole document. */
  path: string;
  code: string;
  severity: Severity;
  message: string;
}

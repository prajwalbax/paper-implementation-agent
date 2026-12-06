import type { Extraction, ReceiptData } from "@/lib/schema";

/** A self-consistent intra-state tax invoice: 2 items at 18%, CGST = SGST = 9%. */
export function goodReceipt(overrides: Partial<ReceiptData> = {}): ReceiptData {
  return {
    document_type: "tax_invoice",
    vendor_name: "Sharma Electronics",
    vendor_gstin: "27AAPFU0939F1ZV",
    buyer_gstin: null,
    invoice_number: "INV-1042",
    invoice_date: "2026-11-20",
    currency: "INR",
    place_of_supply: "Maharashtra",
    line_items: [
      { description: "USB-C cable", hsn_sac: "8544", quantity: "2", unit_price: "250.00", amount: "500.00", gst_rate: "18" },
      { description: "Wall charger", hsn_sac: "8504", quantity: "1", unit_price: "1000.00", amount: "1000.00", gst_rate: "18" },
    ],
    subtotal: "1500.00",
    discount: null,
    cgst: "135.00",
    sgst: "135.00",
    igst: null,
    cess: null,
    round_off: null,
    total: "1770.00",
    payment_mode: "upi",
    ...overrides,
  };
}

export function goodExtraction(overrides: Partial<Extraction> = {}): Extraction {
  const r = goodReceipt();
  return {
    ...r,
    date_as_printed: "20/11/2026",
    confidence: { vendor_name: "high", invoice_date: "high", total: "high", taxes: "high" },
    notes: null,
    ...overrides,
  };
}

export const TODAY = new Date("2026-12-06T10:00:00Z");

import type { Extraction } from "../schema";
import { ExtractError, type ExtractImage, type Extractor, type ExtractResult } from "./types";

/**
 * Fixture extractor (EXTRACT_MOCK=1): no network, no cost. It returns a realistic restaurant bill
 * with one deliberate mistake (total misread as 1,870 instead of 1,770) so the review screen
 * always has something to fix. A tiny image (< 2 KB) simulates "not a receipt".
 */
export const MOCK_EXTRACTION: Extraction = {
  document_type: "tax_invoice",
  vendor_name: "Udupi Grand Restaurant",
  vendor_gstin: "27AAPFU0939F1ZV",
  buyer_gstin: null,
  invoice_number: "UG/24-25/1042",
  invoice_date: "2026-11-20",
  date_as_printed: "20/11/2026",
  currency: "INR",
  place_of_supply: "Maharashtra",
  line_items: [
    { description: "Masala Dosa", hsn_sac: "996331", quantity: "2", unit_price: "250.00", amount: "500.00", gst_rate: "18" },
    { description: "Veg Thali", hsn_sac: "996331", quantity: "1", unit_price: "1000.00", amount: "1000.00", gst_rate: "18" },
  ],
  subtotal: "1500.00",
  discount: null,
  cgst: "135.00",
  sgst: "135.00",
  igst: null,
  cess: null,
  round_off: null,
  total: "1870.00",
  payment_mode: "upi",
  confidence: { vendor_name: "high", invoice_date: "high", total: "low", taxes: "high" },
  notes: "Total is partly covered by a fold.",
};

export class MockExtractor implements Extractor {
  async extract(image: ExtractImage): Promise<ExtractResult> {
    await new Promise((r) => setTimeout(r, 300));
    if (image.data.length > 0 && image.data.length < 2048) {
      throw new ExtractError("INVALID_OUTPUT", "mock: tiny image");
    }
    return {
      extraction: structuredClone(MOCK_EXTRACTION),
      model: "mock",
      promptVersion: "mock",
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  }
}

import { describe, expect, it } from "vitest";
import { checkGstin, gstinCheckChar } from "@/lib/validate/gstin";
import { formatINR, normalizeMoney, normalizeNumber } from "@/lib/validate/money";
import { hasErrors, mergeFlags, normalizeExtraction, validateReceipt } from "@/lib/validate";
import { checkPrintedDate, readingsOf } from "@/lib/validate/dates";
import { goodExtraction, goodReceipt, TODAY } from "./fixtures";

const codes = (r = goodReceipt()) => validateReceipt(r, TODAY).map((f) => f.code);

describe("normalizeMoney", () => {
  it.each([
    ["1,23,456.5", "123456.50"],
    ["₹ 1,770.00", "1770.00"],
    ["Rs. 120/-", "120.00"],
    ["INR 99", "99.00"],
    ["-0.40", "-0.40"],
    ["(12.00)", "-12.00"],
    ["0.004", "0.00"],
    ["12.345", "12.35"],
  ])("%s → %s", (input, out) => expect(normalizeMoney(input)).toBe(out));

  it.each(["", "abc", "12.3.4", "1e5", null, undefined])("rejects %s", (input) => expect(normalizeMoney(input)).toBeNull());

  it("normalises plain numbers", () => {
    expect(normalizeNumber("18%")).toBe("18");
    expect(normalizeNumber("1.50")).toBe("1.5");
    expect(normalizeNumber("x")).toBeNull();
  });

  it("formats with Indian grouping", () => {
    expect(formatINR("123456789.5")).toBe("₹12,34,56,789.50");
    expect(formatINR("999")).toBe("₹999.00");
    expect(formatINR("-1500")).toBe("-₹1,500.00");
    expect(formatINR(null)).toBe("—");
  });
});

describe("GSTIN", () => {
  it("accepts a valid GSTIN", () => {
    expect(checkGstin("27AAPFU0939F1ZV")).toBeNull();
    expect(checkGstin("27aapfu0939f1zv")).toBeNull();
    expect(checkGstin("27 AAPFU 0939F 1ZV")).toBeNull();
  });
  it("computes check characters", () => {
    expect(gstinCheckChar("27AAPFU0939F1Z")).toBe("V");
  });
  it("flags a misread character via the checksum", () => {
    expect(checkGstin("27AAPFU0939F1ZW")).toBe("checksum");
    expect(checkGstin("27AAPFU0989F1ZV")).toBe("checksum");
  });
  it("flags bad format and state codes", () => {
    expect(checkGstin("27AAPFU0939F1Z")).toBe("format");
    expect(checkGstin("2AAAPFU0939F1ZV")).toBe("format");
    const bad = "55AAPFU0939F1Z";
    expect(checkGstin(bad + gstinCheckChar(bad))).toBe("state_code");
  });
});

describe("validateReceipt", () => {
  it("passes a consistent tax invoice", () => {
    expect(validateReceipt(goodReceipt(), TODAY)).toEqual([]);
  });

  it("flags a total that doesn't reconcile", () => {
    expect(codes(goodReceipt({ total: "1870.00" }))).toContain("total_mismatch");
  });

  it("tolerates ±₹1 rounding and round_off", () => {
    expect(codes(goodReceipt({ total: "1770.80" }))).toEqual([]);
    expect(codes(goodReceipt({ total: "1771.00", round_off: "1.00" }))).toEqual([]);
  });

  it("accepts discounts", () => {
    const r = goodReceipt({ discount: "100.00", subtotal: "1400.00", cgst: "126.00", sgst: "126.00", total: "1652.00" });
    expect(codes(r)).not.toContain("total_mismatch");
    expect(codes(r)).not.toContain("items_vs_subtotal");
  });

  it("accepts a discount printed as a negative number", () => {
    // Pharmacy bill from the eval: items 320, "Discount -32.00", taxable 288, 6%+6%, round off 0.44.
    const r = goodReceipt({
      line_items: [{ description: "Medicines", hsn_sac: null, quantity: null, unit_price: null, amount: "320.00", gst_rate: "12" }],
      subtotal: "288.00",
      discount: "-32.00",
      cgst: "17.28",
      sgst: "17.28",
      round_off: "0.44",
      total: "323.00",
    });
    expect(codes(r)).toEqual([]);
  });

  it("flags line items that don't add up to subtotal", () => {
    expect(codes(goodReceipt({ subtotal: "1600.00", cgst: "144.00", sgst: "144.00", total: "1888.00" }))).toContain("items_vs_subtotal");
  });

  it("accepts tax-inclusive line amounts", () => {
    const r = goodReceipt({
      line_items: [{ description: "Thali", hsn_sac: null, quantity: "1", unit_price: "1770.00", amount: "1770.00", gst_rate: null }],
    });
    expect(codes(r)).toEqual([]);
  });

  it("checks qty × price per line", () => {
    const r = goodReceipt();
    r.line_items[0].unit_price = "300.00";
    expect(codes(r)).toContain("line_math");
  });

  it("flags CGST/SGST mismatches and IGST mixing", () => {
    expect(codes(goodReceipt({ sgst: "100.00", total: "1735.00" }))).toContain("cgst_sgst_mismatch");
    expect(codes(goodReceipt({ sgst: null, total: "1635.00" }))).toContain("cgst_sgst_pair");
    expect(codes(goodReceipt({ igst: "10.00" }))).toContain("igst_with_cgst");
  });

  it("accepts inter-state IGST", () => {
    expect(codes(goodReceipt({ cgst: null, sgst: null, igst: "270.00" }))).toEqual([]);
  });

  it("checks tax against the rate", () => {
    const r = goodReceipt({ cgst: "60.00", sgst: "60.00", total: "1620.00" });
    expect(codes(r)).toContain("tax_rate_mismatch");
  });

  it("flags GSTIN problems", () => {
    expect(codes(goodReceipt({ vendor_gstin: "27AAPFU0939F1ZW" }))).toContain("gstin_checksum");
    expect(codes(goodReceipt({ vendor_gstin: null }))).toContain("missing_gstin");
  });

  it("flags future dates and suggests the DD/MM swap", () => {
    const flags = validateReceipt(goodReceipt({ invoice_date: "2027-05-11" }), TODAY);
    const f = flags.find((x) => x.code === "future_date");
    expect(f?.message).toContain("2027-11-05");
  });

  it("flags impossible and very old dates", () => {
    expect(codes(goodReceipt({ invoice_date: "2026-02-30" }))).toContain("invalid_date");
    expect(codes(goodReceipt({ invoice_date: "2023-01-01" }))).toContain("old_date");
  });

  it("requires total and date", () => {
    const c = codes(goodReceipt({ total: null, invoice_date: null }));
    expect(c).toContain("missing_total");
    expect(c).toContain("missing_date");
  });

  it("short-circuits non-receipts", () => {
    expect(codes(goodReceipt({ document_type: "not_a_receipt" }))).toEqual(["not_a_receipt"]);
  });
});

describe("normalizeExtraction", () => {
  it("canonicalises amounts and GSTINs", () => {
    const { data, flags } = normalizeExtraction(goodExtraction({ total: "₹1,770", vendor_gstin: "27aapfu0939f1zv" }));
    expect(data.total).toBe("1770.00");
    expect(data.vendor_gstin).toBe("27AAPFU0939F1ZV");
    expect(flags).toEqual([]);
  });

  it("flags unreadable amounts and dates, and low confidence", () => {
    const { data, flags } = normalizeExtraction(
      goodExtraction({ total: "1,7?0", invoice_date: "20/11/2026", confidence: { vendor_name: "high", invoice_date: "high", total: "low", taxes: "high" } }),
    );
    expect(data.total).toBeNull();
    expect(data.invoice_date).toBeNull();
    expect(flags.map((f) => f.code).sort()).toEqual(["low_confidence", "unparseable_amount", "unparseable_date"]);
  });

  it("merges flags without duplicates", () => {
    const f = { path: "total", code: "x", severity: "error" as const, message: "" };
    expect(mergeFlags([f], [f])).toHaveLength(1);
    expect(hasErrors([f])).toBe(true);
  });
});

describe("printed date cross-check", () => {
  const today = TODAY; // 2026-12-06
  it("reads both interpretations of numeric dates", () => {
    expect(readingsOf("05/11/2026")).toEqual({ dayFirst: "2026-11-05", monthFirst: "2026-05-11" });
    expect(readingsOf("28.11.26")).toEqual({ dayFirst: "2026-11-28", monthFirst: null });
    expect(readingsOf("Dt: 2-12-2026 19:42")).toEqual({ dayFirst: "2026-12-02", monthFirst: "2026-02-12" });
    expect(readingsOf("14 Nov 2026")).toBeNull();
  });

  it("is quiet for unambiguous day-first dates", () => {
    expect(checkPrintedDate("20/11/2026", "2026-11-20", today)).toEqual([]);
    expect(checkPrintedDate("14 Nov 2026", "2026-11-14", today)).toEqual([]);
    expect(checkPrintedDate(null, "2026-11-14", today)).toEqual([]);
  });

  it("warns when both readings are plausible", () => {
    const [f] = checkPrintedDate("05/11/2026", "2026-11-05", today);
    expect(f.code).toBe("ambiguous_date");
    expect(f.message).toContain("5 Nov 2026");
    expect(f.message).toContain("11 May 2026");
  });

  it("stays quiet when the other reading couldn't be a real receipt date", () => {
    // On 10 Mar 2026, "05/03/2026" month-first would be 3 May 2026, in the future.
    expect(checkPrintedDate("05/03/2026", "2026-03-05", new Date("2026-03-10T10:00:00Z"))).toEqual([]);
  });

  it("flags a month-first reading of an Indian date", () => {
    const [f] = checkPrintedDate("02-12-2026", "2026-02-12", today);
    expect(f.code).toBe("date_order");
    expect(f.message).toContain("2 Dec 2026");
  });

  it("flags a reading that matches neither interpretation", () => {
    expect(checkPrintedDate("20/11/2026", "2026-11-21", today)[0].code).toBe("date_printed_mismatch");
  });

  it("feeds into normalizeExtraction as a warning", () => {
    const { flags } = normalizeExtraction(goodExtraction({ date_as_printed: "02/11/2026", invoice_date: "2026-11-02" }), today);
    expect(flags).toEqual([expect.objectContaining({ path: "invoice_date", code: "ambiguous_date", severity: "warn" })]);
  });
});

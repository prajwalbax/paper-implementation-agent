import type { Extraction, Flag, ReceiptData } from "../schema";
import { checkPrintedDate, MAX_AGE_DAYS } from "./dates";
import { checkGstin, cleanGstin } from "./gstin";
import { Decimal, dec, isMoney, normalizeMoney, normalizeNumber, sum } from "./money";

/** ±₹1 covers rupee rounding on printed bills. */
export const TOLERANCE = new Decimal(1);

export interface NormalizeResult {
  data: ReceiptData;
  flags: Flag[];
}

/** Model output → canonical ReceiptData. Values that can't be parsed become null and get flagged. */
export function normalizeExtraction(e: Extraction, today: Date = new Date()): NormalizeResult {
  const flags: Flag[] = [];
  const m = (path: string, v: string | null) => {
    const out = normalizeMoney(v);
    if (v != null && v.trim() !== "" && out == null) {
      flags.push({ path, code: "unparseable_amount", severity: "error", message: `Couldn't read "${v}" as an amount.` });
    }
    return out;
  };
  const date = e.invoice_date && /^\d{4}-\d{2}-\d{2}$/.test(e.invoice_date) ? e.invoice_date : null;
  if (e.invoice_date && !date) {
    flags.push({ path: "invoice_date", code: "unparseable_date", severity: "error", message: `Couldn't read "${e.invoice_date}" as a date.` });
  }
  const data: ReceiptData = {
    document_type: e.document_type,
    vendor_name: e.vendor_name?.trim() || null,
    vendor_gstin: e.vendor_gstin ? cleanGstin(e.vendor_gstin) : null,
    buyer_gstin: e.buyer_gstin ? cleanGstin(e.buyer_gstin) : null,
    invoice_number: e.invoice_number?.trim() || null,
    invoice_date: date,
    currency: /^[A-Z]{3}$/.test(e.currency ?? "") ? e.currency : "INR",
    place_of_supply: e.place_of_supply?.trim() || null,
    line_items: e.line_items.map((li, i) => ({
      description: li.description.trim().slice(0, 300),
      hsn_sac: li.hsn_sac?.trim() || null,
      quantity: normalizeNumber(li.quantity),
      unit_price: m(`line_items.${i}.unit_price`, li.unit_price),
      amount: m(`line_items.${i}.amount`, li.amount),
      gst_rate: normalizeNumber(li.gst_rate),
    })),
    subtotal: m("subtotal", e.subtotal),
    discount: m("discount", e.discount),
    cgst: m("cgst", e.cgst),
    sgst: m("sgst", e.sgst),
    igst: m("igst", e.igst),
    cess: m("cess", e.cess),
    round_off: m("round_off", e.round_off),
    total: m("total", e.total),
    payment_mode: e.payment_mode,
  };
  flags.push(...checkPrintedDate(e.date_as_printed, date, today));
  // Model self-reported low confidence becomes a soft warning so the reviewer looks there first.
  for (const [field, level] of Object.entries(e.confidence)) {
    if (level === "low") {
      const path = field === "taxes" ? "cgst" : field;
      flags.push({ path, code: "low_confidence", severity: "warn", message: "Hard to read on the photo. Please double-check." });
    }
  }
  return { data, flags };
}

function fmt(d: Decimal) {
  return d.toFixed(2);
}

/** Deterministic checks. Same input → same flags. `today` is injectable for tests. */
export function validateReceipt(r: ReceiptData, today: Date = new Date()): Flag[] {
  const flags: Flag[] = [];
  const add = (path: string, code: string, severity: Flag["severity"], message: string) =>
    flags.push({ path, code, severity, message });

  if (r.document_type === "not_a_receipt") {
    add("", "not_a_receipt", "error", "This doesn't look like a receipt or invoice.");
    return flags;
  }

  // --- required fields
  if (!isMoney(r.total)) add("total", "missing_total", "error", "Total is missing.");
  if (!r.invoice_date) add("invoice_date", "missing_date", "error", "Date is missing.");
  if (!r.vendor_name) add("vendor_name", "missing_vendor", "warn", "Vendor name is missing.");

  // --- date sanity
  if (r.invoice_date) {
    const d = new Date(`${r.invoice_date}T00:00:00Z`);
    const [y, mo, da] = r.invoice_date.split("-").map(Number);
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() !== y || d.getUTCMonth() + 1 !== mo || d.getUTCDate() !== da) {
      add("invoice_date", "invalid_date", "error", "That date doesn't exist.");
    } else {
      const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
      const ageDays = (todayUtc - d.getTime()) / 86_400_000;
      if (ageDays < -1) {
        // A future date is the classic DD/MM vs MM/DD swap.
        const swapped = da <= 12 && mo !== da ? ` Did you mean ${y}-${String(da).padStart(2, "0")}-${String(mo).padStart(2, "0")}?` : "";
        add("invoice_date", "future_date", "error", `Date is in the future.${swapped}`);
      } else if (ageDays > MAX_AGE_DAYS) {
        add("invoice_date", "old_date", "warn", "Date is more than 2 years old.");
      }
    }
  }

  // --- GSTINs
  for (const field of ["vendor_gstin", "buyer_gstin"] as const) {
    const g = r[field];
    if (!g) continue;
    const problem = checkGstin(g);
    if (problem === "format") add(field, "gstin_format", "error", "GSTIN should be 15 characters like 27ABCDE1234F1Z5.");
    else if (problem === "state_code") add(field, "gstin_state", "error", "GSTIN starts with an unknown state code.");
    else if (problem === "checksum") add(field, "gstin_checksum", "error", "GSTIN check digit doesn't match. One character is probably misread.");
  }
  if (r.document_type === "tax_invoice" && !r.vendor_gstin) {
    add("vendor_gstin", "missing_gstin", "warn", "Tax invoices normally carry the seller's GSTIN.");
  }

  // --- line items
  r.line_items.forEach((li, i) => {
    if (!isMoney(li.amount)) {
      add(`line_items.${i}.amount`, "missing_amount", "warn", "Line amount is missing.");
      return;
    }
    if (li.quantity && isMoney(li.unit_price)) {
      const expected = new Decimal(li.quantity).times(li.unit_price);
      if (expected.minus(li.amount).abs().gt(TOLERANCE)) {
        add(`line_items.${i}.amount`, "line_math", "warn", `Qty × price = ₹${fmt(expected)}, but amount says ₹${li.amount}.`);
      }
    }
  });

  // --- taxes
  const hasCgst = isMoney(r.cgst) && !dec(r.cgst).isZero();
  const hasSgst = isMoney(r.sgst) && !dec(r.sgst).isZero();
  const hasIgst = isMoney(r.igst) && !dec(r.igst).isZero();
  if ((hasCgst || hasSgst) && hasIgst) {
    add("igst", "igst_with_cgst", "error", "A bill has either CGST+SGST (same state) or IGST (other state), not both.");
  }
  if (hasCgst !== hasSgst) {
    add(hasCgst ? "sgst" : "cgst", "cgst_sgst_pair", "error", "CGST and SGST always come as a pair.");
  } else if (hasCgst && hasSgst && dec(r.cgst).minus(dec(r.sgst)).abs().gt(TOLERANCE)) {
    add("sgst", "cgst_sgst_mismatch", "error", `CGST (₹${r.cgst}) and SGST (₹${r.sgst}) should be equal.`);
  }
  const taxTotal = sum([r.cgst, r.sgst, r.igst, r.cess]);
  // Bills print discounts as "32.00" or "-32.00"; either way it reduces the amount.
  const discount = dec(r.discount).abs();

  // Subtotal: printed value, else sum of line items.
  const itemsSum = sum(r.line_items.map((li) => li.amount));
  const hasItems = r.line_items.some((li) => isMoney(li.amount));
  // Some receipts print tax-inclusive line amounts. Accept either interpretation.
  if (isMoney(r.subtotal) && hasItems) {
    const sub = dec(r.subtotal);
    const matchesExcl = itemsSum.minus(sub).abs().lte(TOLERANCE);
    const matchesIncl = itemsSum.minus(sub.plus(taxTotal)).abs().lte(TOLERANCE);
    const matchesAfterDiscount = itemsSum.minus(discount).minus(sub).abs().lte(TOLERANCE);
    if (!matchesExcl && !matchesIncl && !matchesAfterDiscount) {
      add("subtotal", "items_vs_subtotal", "error", `Line items add up to ₹${fmt(itemsSum)}, but subtotal says ₹${r.subtotal}.`);
    }
  }

  // Rate check: if every line has the same rate, tax should be rate × taxable.
  const rates = new Set(r.line_items.map((li) => li.gst_rate).filter(Boolean));
  if (rates.size === 1 && isMoney(r.subtotal) && taxTotal.gt(0)) {
    const rate = new Decimal([...rates][0]!);
    const expectedTax = dec(r.subtotal).times(rate).dividedBy(100);
    const gstOnly = sum([r.cgst, r.sgst, r.igst]);
    if (expectedTax.minus(gstOnly).abs().gt(TOLERANCE)) {
      add(hasIgst ? "igst" : "cgst", "tax_rate_mismatch", "warn", `${rate}% of ₹${r.subtotal} is ₹${fmt(expectedTax)}, but tax adds up to ₹${fmt(gstOnly)}.`);
    }
  }

  // Grand total reconciliation.
  if (isMoney(r.total)) {
    const total = dec(r.total);
    const base = isMoney(r.subtotal) ? dec(r.subtotal) : hasItems ? itemsSum : null;
    if (base) {
      const roundOff = dec(r.round_off);
      const candidates = [
        base.plus(taxTotal).minus(discount).plus(roundOff),
        base.plus(taxTotal).plus(roundOff), // discount already inside subtotal
        base.plus(roundOff), // tax-inclusive subtotal
        base.minus(discount).plus(roundOff),
      ];
      if (!candidates.some((c) => c.minus(total).abs().lte(TOLERANCE))) {
        add("total", "total_mismatch", "error", `Subtotal + taxes − discount = ₹${fmt(candidates[0])}, but total says ₹${r.total}.`);
      }
    }
    if (total.isNeg()) add("total", "negative_total", "error", "Total can't be negative.");
  }

  return flags;
}

/** Merge extraction-time flags (unparseable values, low confidence) with rule flags, dropping duplicates by path+code. */
export function mergeFlags(...lists: Flag[][]): Flag[] {
  const seen = new Set<string>();
  const out: Flag[] = [];
  for (const f of lists.flat()) {
    const k = `${f.path}|${f.code}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(f);
    }
  }
  return out;
}

export const hasErrors = (flags: Flag[]) => flags.some((f) => f.severity === "error");

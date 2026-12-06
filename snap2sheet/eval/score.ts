import Decimal from "decimal.js";
import type { Flag, ReceiptData } from "../lib/schema";

/** Partial ground truth: only the fields present are scored. `null` means "should be empty". */
export type Expected = Partial<Omit<ReceiptData, "line_items">> & { line_items_count?: number };

export interface FieldResult {
  field: string;
  pass: boolean;
  expected: unknown;
  got: unknown;
  /** The pipeline raised a flag on this field, so a human would look at it. */
  flagged: boolean;
}

const MONEY = new Set(["subtotal", "discount", "cgst", "sgst", "igst", "cess", "round_off", "total"]);

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|llp|the)\b/g, "")
    .replace(/[^a-z0-9]/g, "");

function moneyEq(a: unknown, b: unknown) {
  const zeroish = (v: unknown) => v == null || (typeof v === "string" && new Decimal(v).isZero());
  if (zeroish(a) && zeroish(b)) return true;
  if (a == null || b == null) return false;
  return new Decimal(a as string).abs().eq(new Decimal(b as string).abs()); // discount sign conventions vary
}

/** Arithmetic errors implicate every amount: the reviewer has to recheck the numbers anyway. */
const RECONCILIATION_ERRORS = new Set(["total_mismatch", "items_vs_subtotal", "tax_rate_mismatch", "cgst_sgst_pair", "cgst_sgst_mismatch", "igst_with_cgst"]);

export function scoreSample(expected: Expected, got: ReceiptData | null, flags: Flag[]): FieldResult[] {
  const numbersFlagged = flags.some((f) => f.severity === "error" && RECONCILIATION_ERRORS.has(f.code));
  return Object.entries(expected).map(([field, exp]) => {
    const flagged =
      flags.some((f) => f.path === field || f.path === "" || (field === "line_items_count" && f.path.startsWith("line_items"))) ||
      (MONEY.has(field) && numbersFlagged);
    if (!got) return { field, pass: false, expected: exp, got: null, flagged: false };
    let value: unknown;
    let pass: boolean;
    if (field === "line_items_count") {
      value = got.line_items.length;
      pass = value === exp;
    } else {
      value = got[field as keyof ReceiptData];
      if (MONEY.has(field)) pass = moneyEq(exp, value);
      else if (field === "vendor_name") {
        pass = exp == null ? value == null : typeof value === "string" && (norm(value).includes(norm(exp as string)) || norm(exp as string).includes(norm(value)));
      } else pass = (exp ?? null) === (value ?? null);
    }
    return { field, pass, expected: exp, got: value, flagged };
  });
}

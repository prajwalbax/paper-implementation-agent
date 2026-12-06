import Decimal from "decimal.js";
import { MONEY_RE } from "../schema";

Decimal.set({ precision: 30, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };

/**
 * Turns whatever the model (or a human) wrote into a canonical money string, or null.
 * Accepts "₹1,23,456.50", "Rs. 120", "120/-", "(12.00)", "-0.40". Rejects anything ambiguous.
 */
export function normalizeMoney(input: string | null | undefined): string | null {
  if (input == null) return null;
  let s = String(input).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s
    .replace(/₹|INR|Rs\.?/gi, "")
    .replace(/\/-$/, "")
    .replace(/[,\s]/g, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const d = new Decimal(s).toDecimalPlaces(2);
  const out = (negative ? d.negated() : d).toFixed(2);
  return out === "-0.00" ? "0.00" : out;
}

/** Plain decimal number (quantity, rate). */
export function normalizeNumber(input: string | null | undefined): string | null {
  if (input == null) return null;
  const s = String(input).replace(/[,%\s]/g, "").trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return new Decimal(s).toString();
}

export function isMoney(s: string | null | undefined): s is string {
  return s != null && MONEY_RE.test(s);
}

export function dec(s: string | null | undefined): Decimal {
  return isMoney(s) ? new Decimal(s) : new Decimal(0);
}

export function sum(values: (string | null | undefined)[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(dec(v)), new Decimal(0));
}

export function formatINR(s: string | null | undefined): string {
  if (!isMoney(s)) return "—";
  const d = new Decimal(s);
  const [int, frac] = d.abs().toFixed(2).split(".");
  // Indian grouping: last 3 digits, then pairs.
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${d.isNeg() ? "-" : ""}₹${rest ? `${rest},` : ""}${last3}.${frac}`;
}

import type { Flag } from "../schema";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MAX_AGE_DAYS = 730;

function iso(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function humanDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Within the window a real receipt could come from: not in the future, not older than 2 years. */
export function isPlausible(isoDate: string, today: Date): boolean {
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const age = (t - new Date(`${isoDate}T00:00:00Z`).getTime()) / 86_400_000;
  return age >= -1 && age <= MAX_AGE_DAYS;
}

/** Both readings of an all-numeric printed date like "05/11/2026" or "5-11-26". Null if not numeric. */
export function readingsOf(printed: string): { dayFirst: string | null; monthFirst: string | null } | null {
  const m = printed.match(/\b(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{4}|\d{2})\b/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return { dayFirst: iso(y, b, a), monthFirst: iso(y, a, b) };
}

/**
 * Cross-checks the model's ISO date against the date as printed. Indian bills are day-first,
 * so a month-first reading is suspicious, and a date that reads validly both ways is worth a look.
 * Returns warnings only: they are extraction-time flags and clear once the user edits the date.
 */
export function checkPrintedDate(printed: string | null, isoDate: string | null, today: Date): Flag[] {
  if (!printed || !isoDate) return [];
  const r = readingsOf(printed);
  if (!r) return []; // "14 Nov 2026" and similar are unambiguous
  const flag = (code: string, message: string): Flag[] => [{ path: "invoice_date", code, severity: "warn", message }];

  if (r.dayFirst && isoDate === r.dayFirst) {
    if (r.monthFirst && r.monthFirst !== r.dayFirst && isPlausible(r.monthFirst, today) && isPlausible(r.dayFirst, today)) {
      return flag(
        "ambiguous_date",
        `Printed as "${printed}". We read it day-first as ${humanDate(r.dayFirst)}; month-first it would be ${humanDate(r.monthFirst)}.`,
      );
    }
    return [];
  }
  if (r.monthFirst && isoDate === r.monthFirst && r.dayFirst) {
    return flag(
      "date_order",
      `Printed as "${printed}", which in India normally means ${humanDate(r.dayFirst)}, but it was read as ${humanDate(r.monthFirst)}.`,
    );
  }
  if (isoDate !== r.dayFirst && isoDate !== r.monthFirst) {
    return flag("date_printed_mismatch", `Printed as "${printed}" but read as ${humanDate(isoDate)}. Please check.`);
  }
  return [];
}

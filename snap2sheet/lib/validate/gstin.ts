/*
 * GSTIN: 2-digit state code + 10-char PAN + entity number + 'Z' (by default) + check character.
 * The check character uses the mod-36 scheme over the first 14 characters.
 */

const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const FORMAT = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][A-Z0-9][0-9A-Z]$/;

// 01–38 are states/UTs (some codes retired but still printed on old bills), 97 = Other Territory, 99 = Centre jurisdiction.
const VALID_STATE_CODES = new Set([...Array.from({ length: 38 }, (_, i) => String(i + 1).padStart(2, "0")), "97", "99"]);

export function gstinCheckChar(first14: string): string {
  let total = 0;
  for (let i = 0; i < 14; i++) {
    const value = CHARSET.indexOf(first14[i]);
    const product = value * (i % 2 === 0 ? 1 : 2);
    total += Math.floor(product / 36) + (product % 36);
  }
  return CHARSET[(36 - (total % 36)) % 36];
}

export type GstinProblem = "format" | "state_code" | "checksum";

export function cleanGstin(raw: string): string {
  return raw.toUpperCase().replace(/[\s-]/g, "");
}

export function checkGstin(raw: string): GstinProblem | null {
  const g = cleanGstin(raw);
  if (!FORMAT.test(g)) return "format";
  if (!VALID_STATE_CODES.has(g.slice(0, 2))) return "state_code";
  if (gstinCheckChar(g.slice(0, 14)) !== g[14]) return "checksum";
  return null;
}

/**
 * Money handling for the whole app.
 *
 * Rules:
 * - Postgres stores NUMERIC(14,2) rupees.
 * - TypeScript calculates in integer paise (1 rupee = 100 paise).
 * - Floating-point arithmetic is never used for a financial calculation.
 * - Every conversion between the two worlds lives in this file.
 */

export type Paise = number;

export const MAX_PAISE = 9_999_999_900; // ₹9,99,99,999 in paise

export function isPaise(value: number): value is Paise {
  return (
    Number.isInteger(value) &&
    Number.isSafeInteger(value) &&
    Math.abs(value) <= MAX_PAISE
  );
}

/** Keeps digits and one decimal point, at most two decimal places. */
export function sanitizeAmountInput(raw: string): string {
  let value = raw.replace(/[^\d.]/g, "");
  const dot = value.indexOf(".");
  if (dot !== -1) {
    value = value.slice(0, dot + 1) + value.slice(dot + 1).replace(/\./g, "");
  }
  const [whole, decimals] = value.split(".");
  if (decimals === undefined) return whole;
  return `${whole}.${decimals.slice(0, 2)}`;
}

/**
 * Parses a rupee string like "1,150", "1150.50" or "0.5" into integer paise.
 * Returns null for anything that is not a valid non-negative amount.
 */
export function parseRupeeInput(raw: string): Paise | null {
  const cleaned = raw.replace(/[,\s₹]/g, "");
  if (!cleaned || cleaned === ".") return null;
  if (!/^\d*\.?\d{0,2}$/.test(cleaned)) return null;

  const [wholeRaw, fractionRaw = ""] = cleaned.split(".");
  const whole = Number(wholeRaw || "0");
  const fraction = Number(fractionRaw.padEnd(2, "0").slice(0, 2));

  const paise = whole * 100 + fraction;
  if (!Number.isSafeInteger(paise) || paise > MAX_PAISE) return null;
  return paise;
}

/** Exact integer paise → "123.45" for NUMERIC columns. */
export function paiseToDb(paise: Paise): string {
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Not a safe paise integer: ${paise}`);
  }
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/**
 * NUMERIC from Postgres (string like "123.45", "123", "-5.00") → paise.
 * Returns null for null/empty. Throws on anything malformed — a bad
 * number in the database is a bug we want to see, not round away.
 */
export function dbToPaise(value: string | number | null | undefined): Paise | null {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (raw === "") return null;

  const match = /^(-?)(\d+)(?:\.(\d{1,10}))?$/.exec(raw);
  if (!match) throw new Error(`Malformed numeric from database: "${raw}"`);

  const sign = match[1] === "-" ? -1 : 1;
  const whole = Number(match[2]) * 100;
  const fractionDigits = (match[3] ?? "").slice(0, 2).padEnd(2, "0");
  const fraction = Number(fractionDigits);

  const paise = sign * (whole + fraction);
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Numeric out of safe range: "${raw}"`);
  }
  return paise;
}

const rupeeGrouping = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/** ₹1,150 · ₹1,150.50 · -₹650 — display only, never used in maths. */
export function formatPaise(paise: Paise): string {
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Not a safe paise integer: ${paise}`);
  }
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const fraction = abs % 100;
  const fractionText =
    fraction === 0 ? "" : `.${String(fraction).padStart(2, "0")}`;
  return `${sign}₹${rupeeGrouping.format(rupees)}${fractionText}`;
}

/** Plain number, no symbol — for CSV exports. */
export function formatPaisePlain(paise: Paise): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

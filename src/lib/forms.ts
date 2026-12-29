import { isISODate } from "@/lib/dates";
import { parseRupeeInput, type Paise } from "@/lib/money";

/**
 * Shared shape for every form that reports back to a client component.
 * Server actions cannot export non-async values, so the type and its
 * helpers live here.
 */
export type FormState = {
  status: "idle" | "success" | "error";
  message?: string;
};

export const IDLE_FORM_STATE: FormState = { status: "idle" };

export function formError(message: string): FormState {
  return { status: "error", message };
}

export function formSuccess(message: string): FormState {
  return { status: "success", message };
}

export type PaiseField =
  | { ok: true; paise: Paise }
  | { ok: false; error: string };

/** Reads a rupee input and converts it to paise, with a field label. */
export function readPaise(
  formData: FormData,
  key: string,
  label: string,
): PaiseField {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return { ok: false, error: `Enter ${label}.` };
  const paise = parseRupeeInput(raw);
  if (paise === null) {
    return { ok: false, error: `That ${label} is not a valid amount.` };
  }
  return { ok: true, paise };
}

/**
 * Like `readPaise`, but a blank field means zero. Used for optional
 * money fields such as the three CIH amounts.
 */
export function readPaiseOrZero(
  formData: FormData,
  key: string,
  label: string,
): PaiseField {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return { ok: true, paise: 0 };
  const paise = parseRupeeInput(raw);
  if (paise === null) {
    return { ok: false, error: `That ${label} is not a valid amount.` };
  }
  return { ok: true, paise };
}

export function readText(
  formData: FormData,
  key: string,
  maxLength: number,
): string {
  return String(formData.get(key) ?? "")
    .trim()
    .slice(0, maxLength);
}

/** Returns "" for anything that is not a real calendar date. */
export function readDate(formData: FormData, key: string): string {
  const raw = String(formData.get(key) ?? "").trim();
  return isISODate(raw) ? raw : "";
}

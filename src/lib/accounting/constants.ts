import type {
  CashAccount,
  CashMovementType,
  PaymentSource,
  PhysicalAccount,
  Paise,
} from "./types";

/**
 * Note denominations the drawer count screen accepts, in paise,
 * smallest first. ₹10 → 1000 paise … ₹500 → 50000 paise.
 */
export const DENOMINATIONS_PAISE: readonly Paise[] = [
  1_000, 2_000, 5_000, 10_000, 20_000, 50_000,
];

/**
 * ₹3,000 — only the *default* suggestion for a new day's operating float.
 * It is editable per day and in settings. No formula may read this
 * constant directly; it exists so the settings screen has a starting point.
 */
export const DEFAULT_OPERATING_FLOAT_PAISE: Paise = 300_000;

/** Transfers are only allowed between the two physical cash accounts. */
export const TRANSFERABLE_ACCOUNTS: readonly PhysicalAccount[] = [
  "drawer",
  "cih",
];

export const ACCOUNT_LABELS: Record<CashAccount, string> = {
  drawer: "Operating drawer",
  cih: "Cash in hand (CIH)",
  upi: "Bank / UPI",
};

export const PAYMENT_SOURCE_LABELS: Record<PaymentSource, string> = {
  drawer: "Operating drawer",
  cih: "CIH",
};

export const MOVEMENT_TYPE_LABELS: Record<CashMovementType, string> = {
  expense_payment: "Expense paid",
  expense_reversal: "Expense voided",
  vendor_payment: "Vendor payment",
  vendor_payment_reversal: "Vendor payment voided",
  transfer: "Transfer",
  other_in: "Cash added",
  other_out: "Cash withdrawn",
  cash_sale: "Cash sales",
  upi_sale: "UPI sales",
};

export const RECONCILIATION_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  reconciled: "Reconciled",
  needs_review: "Needs review",
};

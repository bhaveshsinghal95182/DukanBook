import type { Paise } from "../money";

export type { Paise };

/** The three money accounts the shop keeps. */
export type CashAccount = "drawer" | "cih" | "upi";

/** Accounts that hold physical cash. UPI money sits in the bank. */
export type PhysicalAccount = "drawer" | "cih";

export type Direction = "in" | "out";

/** Where a cash payment (expense or vendor payment) is paid from. */
export type PaymentSource = "drawer" | "cih";

export type CashMovementType =
  | "expense_payment"
  | "expense_reversal"
  | "vendor_payment"
  | "vendor_payment_reversal"
  | "transfer"
  | "other_in"
  | "other_out"
  | "cash_sale"
  | "upi_sale";

export type CashMovementReferenceType =
  | "expense"
  | "vendor_payment"
  | "reconciliation"
  | "manual";

export type ReconciliationStatus = "draft" | "reconciled" | "needs_review";

export class AccountingError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "AccountingError";
    this.code = code;
  }
}

export interface AccountOpenings {
  drawerPaise: Paise;
  cihPaise: Paise;
  upiPaise: Paise;
}

export interface AccountBalances extends AccountOpenings {
  /** drawer + cih — money that exists as notes and coins. */
  totalPhysicalCashPaise: Paise;
  /** drawer + cih + upi. */
  totalWithUpiPaise: Paise;
}

/**
 * The shape of one ledger row, as far as the accounting engine is concerned.
 * A transfer uses sourceAccount/destinationAccount; every other type uses
 * account + direction. The two shapes are mutually exclusive.
 */
export interface CashMovementLike {
  type: CashMovementType;
  amountPaise: Paise;
  account?: CashAccount | null;
  direction?: Direction | null;
  sourceAccount?: PhysicalAccount | null;
  destinationAccount?: PhysicalAccount | null;
}

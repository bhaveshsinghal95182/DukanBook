import { isPaise, type Paise } from "../money";
import {
  AccountingError,
  type AccountBalances,
  type AccountOpenings,
  type CashMovementLike,
} from "./types";

export function assertPaise(value: number, name: string): Paise {
  if (!isPaise(value)) {
    throw new AccountingError(
      `${name} must be an integer paise amount (got ${value})`,
      "invalid_paise",
    );
  }
  return value;
}

export function assertNonNegative(value: number, name: string): Paise {
  const paise = assertPaise(value, name);
  if (paise < 0) {
    throw new AccountingError(
      `${name} cannot be negative (got ${paise})`,
      "negative_amount",
    );
  }
  return paise;
}

/**
 * Balances of the three accounts, derived from opening balances plus
 * every ledger movement. This is the only place a balance is computed.
 *
 * - A transfer moves money between drawer and CIH and never touches UPI,
 *   so total physical cash never changes.
 * - Every other movement is a plain in/out on one account.
 */
export function calculateAccountBalances(
  openings: AccountOpenings,
  movements: readonly CashMovementLike[],
): AccountBalances {
  let drawer = assertNonNegative(openings.drawerPaise, "opening drawer");
  let cih = assertNonNegative(openings.cihPaise, "opening CIH");
  let upi = assertNonNegative(openings.upiPaise, "opening UPI");

  for (const movement of movements) {
    const amount = assertNonNegative(movement.amountPaise, "movement amount");

    if (movement.type === "transfer") {
      const { sourceAccount, destinationAccount } = movement;
      if (!sourceAccount || !destinationAccount) {
        throw new AccountingError(
          "A transfer must name both source and destination accounts",
          "invalid_transfer",
        );
      }
      if (sourceAccount === destinationAccount) {
        throw new AccountingError(
          "A transfer needs two different accounts",
          "invalid_transfer",
        );
      }
      if (movement.account || movement.direction) {
        throw new AccountingError(
          "A transfer must not carry a single account/direction",
          "invalid_transfer",
        );
      }

      if (sourceAccount === "drawer") drawer -= amount;
      if (sourceAccount === "cih") cih -= amount;
      if (destinationAccount === "drawer") drawer += amount;
      if (destinationAccount === "cih") cih += amount;
      continue;
    }

    if (!movement.account || !movement.direction) {
      throw new AccountingError(
        `Movement of type "${movement.type}" needs an account and a direction`,
        "invalid_movement",
      );
    }
    if (movement.sourceAccount || movement.destinationAccount) {
      throw new AccountingError(
        `Movement of type "${movement.type}" must not name a transfer source/destination`,
        "invalid_movement",
      );
    }

    const delta = movement.direction === "in" ? amount : -amount;
    if (movement.account === "drawer") drawer += delta;
    else if (movement.account === "cih") cih += delta;
    else upi += delta;
  }

  const totalPhysical = drawer + cih;
  assertPaise(totalPhysical, "total physical cash");

  return {
    drawerPaise: drawer,
    cihPaise: cih,
    upiPaise: upi,
    totalPhysicalCashPaise: totalPhysical,
    totalWithUpiPaise: totalPhysical + upi,
  };
}

/** drawer + cih. Transfers can never change this number. */
export function calculateTotalPhysicalCash(
  drawerPaise: Paise,
  cihPaise: Paise,
): Paise {
  const drawer = assertPaise(drawerPaise, "drawer");
  const cih = assertPaise(cihPaise, "CIH");
  return assertPaise(drawer + cih, "total physical cash");
}

export interface DrawerReconciliationInput {
  /** Drawer balance at the start of the business day. */
  openingDrawerPaise: Paise;
  /**
   * The physical denomination count at close, BEFORE any surplus
   * transfer made after counting. This is the number the user counted.
   */
  closingDrawerCountedPaise: Paise;
  /** Expenses PAID from the drawer on this date (status must be paid). */
  drawerExpensesPaise: Paise;
  /** Vendor payments made from the drawer on this date. */
  drawerVendorPaymentsPaise: Paise;
  /** Drawer → CIH transfers recorded before the count. */
  transfersOutPaise: Paise;
  /** CIH → drawer transfers recorded before the count. */
  transfersInPaise: Paise;
  /** Other cash added to the drawer during the day. */
  otherCashInPaise: Paise;
  /** Other cash taken out of the drawer during the day. */
  otherCashOutPaise: Paise;
}

export interface CashSalesResult {
  cashSalesPaise: Paise;
  isNegative: boolean;
}

/**
 * Cash sales are what the drawer can prove:
 *
 *   cash sales = closing counted − opening
 *                + expenses paid from drawer
 *                + vendor payments from drawer
 *                + transfers out of the drawer
 *                − transfers into the drawer
 *                − other cash in
 *                + other cash out
 *
 * A negative result is not clamped: it means the drawer cannot be explained
 * by the recorded movements, and the day must be flagged for review.
 */
export function calculateCashSales(
  input: DrawerReconciliationInput,
): CashSalesResult {
  const opening = assertNonNegative(
    input.openingDrawerPaise,
    "opening drawer",
  );
  const closing = assertNonNegative(
    input.closingDrawerCountedPaise,
    "closing drawer count",
  );
  const expenses = assertNonNegative(
    input.drawerExpensesPaise,
    "drawer expenses",
  );
  const vendorPayments = assertNonNegative(
    input.drawerVendorPaymentsPaise,
    "drawer vendor payments",
  );
  const transfersOut = assertNonNegative(
    input.transfersOutPaise,
    "transfers out",
  );
  const transfersIn = assertNonNegative(
    input.transfersInPaise,
    "transfers in",
  );
  const otherIn = assertNonNegative(input.otherCashInPaise, "other cash in");
  const otherOut = assertNonNegative(
    input.otherCashOutPaise,
    "other cash out",
  );

  const cashSales = assertPaise(
    closing -
      opening +
      expenses +
      vendorPayments +
      transfersOut -
      transfersIn -
      otherIn +
      otherOut,
    "cash sales",
  );

  return { cashSalesPaise: cashSales, isNegative: cashSales < 0 };
}

export interface CihReconciliationInput {
  openingCihPaise: Paise;
  /** All drawer → CIH transfers of the day, including the post-close surplus. */
  transfersInPaise: Paise;
  /** All CIH → drawer transfers of the day. */
  transfersOutPaise: Paise;
  /** Expenses PAID from CIH on this date. */
  cihExpensesPaise: Paise;
  /** Vendor payments made from CIH on this date. */
  cihVendorPaymentsPaise: Paise;
  otherAdditionsPaise: Paise;
  otherWithdrawalsPaise: Paise;
}

export interface CihResult {
  closingCihPaise: Paise;
  isNegative: boolean;
}

/**
 *   closing CIH = opening CIH
 *                 + transfers in (drawer → CIH)
 *                 − transfers out (CIH → drawer)
 *                 − expenses paid from CIH
 *                 − vendor payments from CIH
 *                 + other additions
 *                 − other withdrawals
 */
export function calculateClosingCih(
  input: CihReconciliationInput,
): CihResult {
  const opening = assertNonNegative(input.openingCihPaise, "opening CIH");
  const transfersIn = assertNonNegative(
    input.transfersInPaise,
    "CIH transfers in",
  );
  const transfersOut = assertNonNegative(
    input.transfersOutPaise,
    "CIH transfers out",
  );
  const expenses = assertNonNegative(input.cihExpensesPaise, "CIH expenses");
  const vendorPayments = assertNonNegative(
    input.cihVendorPaymentsPaise,
    "CIH vendor payments",
  );
  const otherIn = assertNonNegative(
    input.otherAdditionsPaise,
    "CIH other additions",
  );
  const otherOut = assertNonNegative(
    input.otherWithdrawalsPaise,
    "CIH other withdrawals",
  );

  const closing = assertPaise(
    opening +
      transfersIn -
      transfersOut -
      expenses -
      vendorPayments +
      otherIn -
      otherOut,
    "closing CIH",
  );

  return { closingCihPaise: closing, isNegative: closing < 0 };
}

export interface UpiReconciliationInput {
  openingUpiPaise: Paise;
  upiSalesPaise: Paise;
  otherAdditionsPaise: Paise;
  otherWithdrawalsPaise: Paise;
}

export interface UpiResult {
  closingUpiPaise: Paise;
  isNegative: boolean;
}

/**
 * UPI money lives in the bank. Only UPI sales and explicit UPI
 * adjustments touch it — never the drawer, never CIH.
 */
export function calculateClosingUpi(
  input: UpiReconciliationInput,
): UpiResult {
  const opening = assertNonNegative(input.openingUpiPaise, "opening UPI");
  const sales = assertNonNegative(input.upiSalesPaise, "UPI sales");
  const otherIn = assertNonNegative(
    input.otherAdditionsPaise,
    "UPI other additions",
  );
  const otherOut = assertNonNegative(
    input.otherWithdrawalsPaise,
    "UPI other withdrawals",
  );

  const closing = assertPaise(
    opening + sales + otherIn - otherOut,
    "closing UPI",
  );

  return { closingUpiPaise: closing, isNegative: closing < 0 };
}

export interface SurplusInput {
  /** Drawer cash after the count and after any post-close transfers. */
  closingDrawerPaise: Paise;
  /** The float wanted in the drawer for the next business day. */
  targetFloatPaise: Paise;
}

export interface SurplusResult {
  suggestedSurplusPaise: Paise;
  shortfallPaise: Paise;
  /** True when the drawer is below the wanted float. */
  isShortfall: boolean;
}

/**
 * Suggested surplus = closing drawer − wanted float.
 * A negative surplus is reported as a shortfall, never as a negative
 * transfer. The suggestion is never executed automatically.
 */
export function calculateSuggestedSurplus(input: SurplusInput): SurplusResult {
  const closing = assertNonNegative(
    input.closingDrawerPaise,
    "closing drawer",
  );
  const target = assertNonNegative(input.targetFloatPaise, "target float");

  const difference = closing - target;
  if (difference >= 0) {
    return {
      suggestedSurplusPaise: difference,
      shortfallPaise: 0,
      isShortfall: false,
    };
  }
  return {
    suggestedSurplusPaise: 0,
    shortfallPaise: -difference,
    isShortfall: true,
  };
}

export interface PostCloseDrawerInput {
  countedDrawerPaise: Paise;
  postCloseTransfersOutPaise: Paise;
  postCloseTransfersInPaise: Paise;
}

/**
 * The drawer balance the next day starts from: the physical count,
 * adjusted for transfers recorded after counting (the surplus move).
 */
export function calculateClosingDrawerAfterPostClose(
  input: PostCloseDrawerInput,
): Paise {
  const counted = assertNonNegative(
    input.countedDrawerPaise,
    "counted drawer",
  );
  const out = assertNonNegative(
    input.postCloseTransfersOutPaise,
    "post-close transfers out",
  );
  const inAmount = assertNonNegative(
    input.postCloseTransfersInPaise,
    "post-close transfers in",
  );
  return assertPaise(counted - out + inAmount, "closing drawer");
}

export interface DenominationEntry {
  denominationPaise: Paise;
  quantity: number;
}

/** Physical drawer cash = Σ (denomination × quantity). */
export function calculateDenominationTotal(
  entries: readonly DenominationEntry[],
): Paise {
  let total = 0;
  for (const entry of entries) {
    const denomination = assertNonNegative(
      entry.denominationPaise,
      "denomination",
    );
    if (!Number.isInteger(entry.quantity) || entry.quantity < 0) {
      throw new AccountingError(
        `Quantity for ₹${denomination / 100} must be a whole number of notes (got ${entry.quantity})`,
        "invalid_quantity",
      );
    }
    total += denomination * entry.quantity;
    assertPaise(total, "denomination total");
  }
  return total;
}

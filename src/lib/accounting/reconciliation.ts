import type { Paise } from "../money";
import {
  calculateCashSales,
  calculateClosingCih,
  calculateClosingDrawerAfterPostClose,
  calculateClosingUpi,
  calculateSuggestedSurplus,
  assertNonNegative,
  assertPaise,
} from "./cash-calculations";
import type {
  CashSalesResult,
  CihResult,
  SurplusResult,
  UpiResult,
} from "./cash-calculations";

export interface ReconciliationInput {
  openingDrawerPaise: Paise;
  openingCihPaise: Paise;
  openingUpiPaise: Paise;

  /** Physical denomination count, before any post-close surplus transfer. */
  countedDrawerPaise: Paise;
  /** Float wanted in the drawer for the NEXT business day. */
  targetFloatPaise: Paise;
  upiSalesPaise: Paise;

  drawerExpensesPaise: Paise;
  cihExpensesPaise: Paise;
  drawerVendorPaymentsPaise: Paise;
  cihVendorPaymentsPaise: Paise;

  /** Drawer → CIH transfers recorded before the count. */
  transfersOutPaise: Paise;
  /** CIH → drawer transfers recorded before the count. */
  transfersInPaise: Paise;
  /** Drawer → CIH transfers recorded after the count (the surplus move). */
  postCloseTransfersOutPaise: Paise;
  /** CIH → drawer transfers recorded after the count. */
  postCloseTransfersInPaise: Paise;

  otherCashInPaise: Paise;
  otherCashOutPaise: Paise;
  otherCihInPaise: Paise;
  otherCihOutPaise: Paise;
  otherUpiInPaise: Paise;
  otherUpiOutPaise: Paise;
}

export interface ReconciliationResult {
  cashSales: CashSalesResult;
  upiSalesPaise: Paise;
  totalSalesPaise: Paise;
  closingCih: CihResult;
  closingUpi: UpiResult;
  /** Drawer balance the next day starts from. */
  closingDrawerPaise: Paise;
  surplus: SurplusResult;
  needsReview: boolean;
  reviewReasons: string[];
}

/**
 * Runs the full daily reconciliation.
 *
 * Ordering rule that matters:
 * - Cash sales are derived from the COUNT plus the transfers that
 *   happened BEFORE the count.
 * - Closing CIH and the closing drawer include ALL transfers of the
 *   day, including the surplus transfer made after counting.
 * This is why the same transfer appears in one formula but is excluded
 * from the other: a transfer after counting is already outside the
 * counted number, and adding it back would invent sales.
 */
export function calculateReconciliation(
  input: ReconciliationInput,
): ReconciliationResult {
  const cashSales = calculateCashSales({
    openingDrawerPaise: input.openingDrawerPaise,
    closingDrawerCountedPaise: input.countedDrawerPaise,
    drawerExpensesPaise: input.drawerExpensesPaise,
    drawerVendorPaymentsPaise: input.drawerVendorPaymentsPaise,
    transfersOutPaise: input.transfersOutPaise,
    transfersInPaise: input.transfersInPaise,
    otherCashInPaise: input.otherCashInPaise,
    otherCashOutPaise: input.otherCashOutPaise,
  });

  // CIH sees the same transfers from the opposite side:
  // drawer → CIH (pre-count "transfersOut" + post-close
  // "postCloseTransfersOut") is money arriving in CIH, and CIH → drawer
  // ("transfersIn" + "postCloseTransfersIn") is money leaving CIH.
  const closingCih = calculateClosingCih({
    openingCihPaise: input.openingCihPaise,
    transfersInPaise:
      assertNonNegative(input.transfersOutPaise, "transfers out") +
      assertNonNegative(
        input.postCloseTransfersOutPaise,
        "post-close transfers out",
      ),
    transfersOutPaise:
      assertNonNegative(input.transfersInPaise, "transfers in") +
      assertNonNegative(
        input.postCloseTransfersInPaise,
        "post-close transfers in",
      ),
    cihExpensesPaise: input.cihExpensesPaise,
    cihVendorPaymentsPaise: input.cihVendorPaymentsPaise,
    otherAdditionsPaise: input.otherCihInPaise,
    otherWithdrawalsPaise: input.otherCihOutPaise,
  });

  const closingUpi = calculateClosingUpi({
    openingUpiPaise: input.openingUpiPaise,
    upiSalesPaise: input.upiSalesPaise,
    otherAdditionsPaise: input.otherUpiInPaise,
    otherWithdrawalsPaise: input.otherUpiOutPaise,
  });

  const closingDrawerPaise = calculateClosingDrawerAfterPostClose({
    countedDrawerPaise: input.countedDrawerPaise,
    postCloseTransfersOutPaise: input.postCloseTransfersOutPaise,
    postCloseTransfersInPaise: input.postCloseTransfersInPaise,
  });

  const surplus = calculateSuggestedSurplus({
    closingDrawerPaise,
    targetFloatPaise: input.targetFloatPaise,
  });

  const upiSales = assertNonNegative(input.upiSalesPaise, "UPI sales");
  const totalSalesPaise = assertPaise(
    cashSales.cashSalesPaise + upiSales,
    "total sales",
  );

  const reviewReasons: string[] = [];
  if (cashSales.isNegative) {
    reviewReasons.push(
      "Cash sales came out negative — the count cannot be explained by the recorded movements.",
    );
  }
  if (closingCih.isNegative) {
    reviewReasons.push("Closing CIH is negative.");
  }
  if (closingUpi.isNegative) {
    reviewReasons.push("Closing UPI is negative.");
  }
  if (closingDrawerPaise < 0) {
    reviewReasons.push(
      "Closing drawer is negative — more was transferred out than was counted.",
    );
  }

  return {
    cashSales,
    upiSalesPaise: upiSales,
    totalSalesPaise,
    closingCih,
    closingUpi,
    closingDrawerPaise,
    surplus,
    needsReview: reviewReasons.length > 0,
    reviewReasons,
  };
}

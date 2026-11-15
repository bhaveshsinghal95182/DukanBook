import type { Paise } from "../money";
import { AccountingError } from "./types";
import { assertNonNegative, assertPaise } from "./cash-calculations";

export interface VendorPurchaseLike {
  id: string;
  amountPaise: Paise;
}

export interface VendorPaymentLike {
  id: string;
  amountPaise: Paise;
}

/**
 * Outstanding payable = credit received − payments made.
 * Voided purchases and payments are excluded before they reach this
 * function. A negative result means the vendor was overpaid and the
 * shop holds a credit — surfaced, not hidden.
 */
export function calculateVendorOutstanding(
  purchases: readonly VendorPurchaseLike[],
  payments: readonly VendorPaymentLike[],
): Paise {
  let purchasesTotal = 0;
  for (const purchase of purchases) {
    purchasesTotal += assertNonNegative(
      purchase.amountPaise,
      "purchase amount",
    );
  }

  let paymentsTotal = 0;
  for (const payment of payments) {
    paymentsTotal += assertNonNegative(
      payment.amountPaise,
      "payment amount",
    );
  }

  return assertPaise(
    purchasesTotal - paymentsTotal,
    "vendor outstanding",
  );
}

export interface OpenPurchase {
  id: string;
  purchaseDate: string;
  /** Purchase amount minus payments already allocated to it. */
  remainingPaise: Paise;
}

export interface PaymentAllocation {
  purchaseId: string;
  amountPaise: Paise;
}

export interface PaymentAllocationResult {
  allocations: PaymentAllocation[];
  /** Amount left after the open purchases are exhausted. */
  unallocatedPaise: Paise;
}

/**
 * Spreads a payment over the vendor's open purchases, oldest first
 * (FIFO). The caller is expected to reject payments larger than the
 * vendor's total outstanding before calling this, so `unallocatedPaise`
 * staying above zero signals a data problem, not a normal case.
 */
export function allocatePaymentFifo(
  openPurchases: readonly OpenPurchase[],
  paymentPaise: Paise,
): PaymentAllocationResult {
  const payment = assertNonNegative(paymentPaise, "payment amount");
  if (payment === 0) {
    throw new AccountingError(
      "A payment must be more than zero",
      "zero_payment",
    );
  }

  const ordered = [...openPurchases].sort((a, b) => {
    if (a.purchaseDate !== b.purchaseDate) {
      return a.purchaseDate < b.purchaseDate ? -1 : 1;
    }
    return a.id < b.id ? -1 : 1;
  });

  let remainingPayment = payment;
  const allocations: PaymentAllocation[] = [];

  for (const purchase of ordered) {
    if (remainingPayment === 0) break;
    const remainingOnPurchase = assertNonNegative(
      purchase.remainingPaise,
      "purchase remaining",
    );
    if (remainingOnPurchase === 0) continue;

    const applied = Math.min(remainingPayment, remainingOnPurchase);
    allocations.push({ purchaseId: purchase.id, amountPaise: applied });
    remainingPayment -= applied;
  }

  return {
    allocations,
    unallocatedPaise: remainingPayment,
  };
}

export type PaymentValidation =
  | { ok: true }
  | { ok: false; error: string };

/**
 * A payment may not exceed what the vendor is owed. Partial payments
 * are fine. Zero and negative amounts are rejected.
 */
export function validateVendorPaymentAmount(
  outstandingPaise: Paise,
  paymentPaise: number,
): PaymentValidation {
  const outstanding = assertPaise(outstandingPaise, "vendor outstanding");
  const payment = assertPaise(paymentPaise, "payment amount");

  if (payment <= 0) {
    return { ok: false, error: "Payment amount must be more than zero." };
  }
  if (outstanding <= 0) {
    return { ok: false, error: "This vendor has nothing outstanding." };
  }
  if (payment > outstanding) {
    return {
      ok: false,
      error: "Payment is more than the amount outstanding to this vendor.",
    };
  }
  return { ok: true };
}

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  calculateAccountBalances,
  calculateCashSales,
  calculateClosingCih,
  calculateSuggestedSurplus,
  calculateTotalPhysicalCash,
} from "../cash-calculations";
import { allocatePaymentFifo, calculateVendorOutstanding, validateVendorPaymentAmount } from "../vendor-calculations";
import { calculateReconciliation } from "../reconciliation";

const R = (rupees: number): number => Math.round(rupees * 100);

/** Base day: nothing but the drawer float and the count. */
function baseInput() {
  return {
    openingDrawerPaise: R(3000),
    openingCihPaise: R(100000),
    openingUpiPaise: R(0),
    countedDrawerPaise: R(3000),
    targetFloatPaise: R(3000),
    upiSalesPaise: R(0),
    drawerExpensesPaise: 0,
    cihExpensesPaise: 0,
    drawerVendorPaymentsPaise: 0,
    cihVendorPaymentsPaise: 0,
    transfersOutPaise: 0,
    transfersInPaise: 0,
    postCloseTransfersOutPaise: 0,
    postCloseTransfersInPaise: 0,
    otherCashInPaise: 0,
    otherCashOutPaise: 0,
    otherCihInPaise: 0,
    otherCihOutPaise: 0,
    otherUpiInPaise: 0,
    otherUpiOutPaise: 0,
  };
}

test("Test A: normal cash sales", () => {
  const input = baseInput();
  input.countedDrawerPaise = R(3500);
  const result = calculateCashSales({
    openingDrawerPaise: input.openingDrawerPaise,
    closingDrawerCountedPaise: input.countedDrawerPaise,
    drawerExpensesPaise: 0,
    drawerVendorPaymentsPaise: 0,
    transfersOutPaise: 0,
    transfersInPaise: 0,
    otherCashInPaise: 0,
    otherCashOutPaise: 0,
  });
  assert.equal(result.cashSalesPaise, R(500));
  assert.equal(result.isNegative, false);
});

test("Test B: sales with cash expenses", () => {
  const result = calculateCashSales({
    openingDrawerPaise: R(3000),
    closingDrawerCountedPaise: R(4500),
    drawerExpensesPaise: R(500),
    drawerVendorPaymentsPaise: 0,
    transfersOutPaise: 0,
    transfersInPaise: 0,
    otherCashInPaise: 0,
    otherCashOutPaise: 0,
  });
  assert.equal(result.cashSalesPaise, R(2000));
});

test("Test C: vendor credit purchase moves no cash", () => {
  const input = baseInput();
  input.countedDrawerPaise = R(3000);
  const result = calculateReconciliation(input);

  // The purchase itself is a liability; the day's books are unchanged.
  assert.equal(result.closingCih.closingCihPaise, R(100000));
  const outstanding = calculateVendorOutstanding(
    [{ id: "p1", amountPaise: R(10000) }],
    [],
  );
  assert.equal(outstanding, R(10000));
});

test("Test D: partial vendor payment from CIH", () => {
  const validation = validateVendorPaymentAmount(R(10000), R(4000));
  assert.deepEqual(validation, { ok: true });

  const closing = calculateClosingCih({
    openingCihPaise: R(100000),
    transfersInPaise: 0,
    transfersOutPaise: 0,
    cihExpensesPaise: 0,
    cihVendorPaymentsPaise: R(4000),
    otherAdditionsPaise: 0,
    otherWithdrawalsPaise: 0,
  });
  assert.equal(closing.closingCihPaise, R(96000));

  const outstanding = calculateVendorOutstanding(
    [{ id: "p1", amountPaise: R(10000) }],
    [{ id: "v1", amountPaise: R(4000) }],
  );
  assert.equal(outstanding, R(6000));
});

test("Test E: surplus transfer into CIH plus vendor payment from CIH", () => {
  const closing = calculateClosingCih({
    openingCihPaise: R(100000),
    transfersInPaise: R(500),
    transfersOutPaise: 0,
    cihExpensesPaise: 0,
    cihVendorPaymentsPaise: R(10000),
    otherAdditionsPaise: 0,
    otherWithdrawalsPaise: 0,
  });
  assert.equal(closing.closingCihPaise, R(90500));
});

test("Test F: transfer between CIH and drawer keeps total physical cash", () => {
  const balances = calculateAccountBalances(
    { drawerPaise: R(3000), cihPaise: R(100000), upiPaise: R(5000) },
    [
      {
        type: "transfer",
        amountPaise: R(2000),
        sourceAccount: "cih",
        destinationAccount: "drawer",
      },
    ],
  );
  assert.equal(balances.drawerPaise, R(5000));
  assert.equal(balances.cihPaise, R(98000));
  assert.equal(balances.upiPaise, R(5000));
  assert.equal(
    balances.totalPhysicalCashPaise,
    calculateTotalPhysicalCash(R(3000), R(100000)),
  );
  assert.equal(balances.totalWithUpiPaise, R(108000));
});

test("Test G: surplus follows the configured float", () => {
  const withFloat = (target: number) =>
    calculateSuggestedSurplus({
      closingDrawerPaise: R(5000),
      targetFloatPaise: R(target),
    });

  assert.equal(withFloat(3500).suggestedSurplusPaise, R(1500));
  assert.equal(withFloat(4500).suggestedSurplusPaise, R(500));
  assert.equal(withFloat(4500).isShortfall, false);

  const shortfall = withFloat(6000);
  assert.equal(shortfall.suggestedSurplusPaise, 0);
  assert.equal(shortfall.shortfallPaise, R(1000));
  assert.equal(shortfall.isShortfall, true);
});

test("Test H: UPI sales stay out of physical cash", () => {
  const input = baseInput();
  input.countedDrawerPaise = R(5000); // ₹3,000 float + ₹2,000 cash sales
  input.upiSalesPaise = R(5000);

  const result = calculateReconciliation(input);

  assert.equal(result.cashSales.cashSalesPaise, R(2000));
  assert.equal(result.upiSalesPaise, R(5000));
  assert.equal(result.totalSalesPaise, R(7000));
  assert.equal(result.closingCih.closingCihPaise, R(100000)); // unchanged
  assert.equal(result.closingUpi.closingUpiPaise, R(5000)); // bank only
  assert.equal(result.closingDrawerPaise, R(5000)); // cash only
});

test("Test I: transfer out and sales calculation", () => {
  const result = calculateCashSales({
    openingDrawerPaise: R(3000),
    closingDrawerCountedPaise: R(3500),
    drawerExpensesPaise: R(500),
    drawerVendorPaymentsPaise: 0,
    transfersOutPaise: R(1000),
    transfersInPaise: 0,
    otherCashInPaise: 0,
    otherCashOutPaise: 0,
  });
  assert.equal(result.cashSalesPaise, R(2000));

  const cih = calculateClosingCih({
    openingCihPaise: R(100000),
    transfersInPaise: R(1000),
    transfersOutPaise: 0,
    cihExpensesPaise: 0,
    cihVendorPaymentsPaise: 0,
    otherAdditionsPaise: 0,
    otherWithdrawalsPaise: 0,
  });
  assert.equal(cih.closingCihPaise, R(101000));
});

test("vendor payment allocation: FIFO across purchases", () => {
  const allocation = allocatePaymentFifo(
    [
      { id: "new", purchaseDate: "2026-11-05", remainingPaise: R(3000) },
      { id: "old", purchaseDate: "2026-11-01", remainingPaise: R(5000) },
    ],
    R(6000),
  );

  assert.deepEqual(allocation, {
    allocations: [
      { purchaseId: "old", amountPaise: R(5000) },
      { purchaseId: "new", amountPaise: R(1000) },
    ],
    unallocatedPaise: 0,
  });

  const partial = allocatePaymentFifo(
    [{ id: "p1", purchaseDate: "2026-11-01", remainingPaise: R(10000) }],
    R(4000),
  );
  assert.deepEqual(partial.allocations, [
    { purchaseId: "p1", amountPaise: R(4000) },
  ]);
  assert.equal(partial.unallocatedPaise, 0);
});

test("overpayment and zero payments are rejected", () => {
  assert.equal(validateVendorPaymentAmount(R(10000), R(10000)).ok, true);
  assert.equal(validateVendorPaymentAmount(R(10000), R(10001)).ok, false);
  assert.equal(validateVendorPaymentAmount(R(0), R(100)).ok, false);
  assert.equal(validateVendorPaymentAmount(R(500), 0).ok, false);
});

test("post-close surplus transfer does not invent sales", () => {
  // Counted ₹5,000, float ₹3,000, ₹2,000 moved to CIH after counting.
  const input = baseInput();
  input.countedDrawerPaise = R(5000);
  input.targetFloatPaise = R(3000);
  input.postCloseTransfersOutPaise = R(2000);

  const result = calculateReconciliation(input);

  assert.equal(result.cashSales.cashSalesPaise, R(2000));
  assert.equal(result.closingDrawerPaise, R(3000));
  assert.equal(result.closingCih.closingCihPaise, R(102000));
  assert.equal(result.surplus.suggestedSurplusPaise, 0);
});

test("negative cash sales flags the day for review", () => {
  const input = baseInput();
  input.countedDrawerPaise = R(2000); // ₹1,000 missing from the drawer
  const result = calculateReconciliation(input);

  assert.equal(result.cashSales.cashSalesPaise, R(-1000));
  assert.equal(result.cashSales.isNegative, true);
  assert.equal(result.needsReview, true);
  assert.ok(result.reviewReasons.length >= 1);
});

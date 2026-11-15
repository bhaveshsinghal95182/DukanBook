import assert from "node:assert/strict";
import { test } from "node:test";

import { AccountingError } from "../types";
import {
  calculateExpenseTotals,
  groupAmountsByCategory,
} from "../expense-calculations";
import {
  allocatePaymentFifo,
  calculateVendorOutstanding,
  validateVendorPaymentAmount,
} from "../vendor-calculations";

const R = (rupees: number): number => Math.round(rupees * 100);

test("expenses: split by the account that paid, unpaid kept apart", () => {
  const totals = calculateExpenseTotals([
    { amountPaise: R(500), paymentSource: "drawer", status: "paid" },
    { amountPaise: R(250), paymentSource: "drawer", status: "paid" },
    { amountPaise: R(4000), paymentSource: "cih", status: "paid" },
    { amountPaise: R(900), paymentSource: "drawer", status: "unpaid" },
  ]);

  assert.deepEqual(totals, {
    drawerPaise: R(750),
    cihPaise: R(4000),
    unpaidPaise: R(900),
    totalPaidPaise: R(4750),
  });
});

test("expenses: an unpaid bill moves no cash", () => {
  const totals = calculateExpenseTotals([
    { amountPaise: R(1200), paymentSource: "cih", status: "unpaid" },
  ]);

  assert.equal(totals.drawerPaise, 0);
  assert.equal(totals.cihPaise, 0);
  assert.equal(totals.totalPaidPaise, 0);
  assert.equal(totals.unpaidPaise, R(1200));
});

test("expenses: no list is all zeroes", () => {
  const totals = calculateExpenseTotals([]);
  assert.equal(totals.totalPaidPaise, 0);
  assert.equal(totals.unpaidPaise, 0);
});

test("expenses: negative amounts are rejected", () => {
  assert.throws(
    () =>
      calculateExpenseTotals([
        { amountPaise: -1, paymentSource: "drawer", status: "paid" },
      ]),
    AccountingError,
  );
});

test("categories: totals add up, count, and sort largest first", () => {
  const totals = groupAmountsByCategory([
    { categoryId: "ghee", amountPaise: R(500) },
    { categoryId: "sugar", amountPaise: R(2000) },
    { categoryId: "ghee", amountPaise: R(300) },
    { categoryId: "labour", amountPaise: R(100) },
  ]);

  assert.deepEqual(totals, [
    { categoryId: "sugar", count: 1, totalPaise: R(2000) },
    { categoryId: "ghee", count: 2, totalPaise: R(800) },
    { categoryId: "labour", count: 1, totalPaise: R(100) },
  ]);
});

test("categories: an empty list has no groups", () => {
  assert.deepEqual(groupAmountsByCategory([]), []);
});

test("vendors: outstanding is purchases minus payments", () => {
  const outstanding = calculateVendorOutstanding(
    [
      { id: "p1", amountPaise: R(10000) },
      { id: "p2", amountPaise: R(2500) },
    ],
    [
      { id: "v1", amountPaise: R(4000) },
      { id: "v2", amountPaise: R(500) },
    ],
  );
  assert.equal(outstanding, R(8000));
});

test("vendors: an overpayment shows as a negative balance", () => {
  const outstanding = calculateVendorOutstanding(
    [{ id: "p1", amountPaise: R(1000) }],
    [{ id: "v1", amountPaise: R(1500) }],
  );
  assert.equal(outstanding, R(-500));
});

test("vendors: no purchases and no payments is zero", () => {
  assert.equal(calculateVendorOutstanding([], []), 0);
});

test("allocation: a payment smaller than the oldest purchase stays on it", () => {
  const result = allocatePaymentFifo(
    [
      { id: "old", purchaseDate: "2026-11-01", remainingPaise: R(5000) },
      { id: "new", purchaseDate: "2026-11-02", remainingPaise: R(3000) },
    ],
    R(1200),
  );

  assert.deepEqual(result.allocations, [
    { purchaseId: "old", amountPaise: R(1200) },
  ]);
  assert.equal(result.unallocatedPaise, 0);
});

test("allocation: a payment that exactly clears the oldest purchase", () => {
  const result = allocatePaymentFifo(
    [
      { id: "old", purchaseDate: "2026-11-01", remainingPaise: R(5000) },
      { id: "new", purchaseDate: "2026-11-02", remainingPaise: R(3000) },
    ],
    R(5000),
  );

  assert.deepEqual(result.allocations, [
    { purchaseId: "old", amountPaise: R(5000) },
  ]);
});

test("allocation: settled purchases are skipped", () => {
  const result = allocatePaymentFifo(
    [
      { id: "settled", purchaseDate: "2026-11-01", remainingPaise: 0 },
      { id: "open", purchaseDate: "2026-11-02", remainingPaise: R(800) },
    ],
    R(500),
  );

  assert.deepEqual(result.allocations, [
    { purchaseId: "open", amountPaise: R(500) },
  ]);
});

test("allocation: a payment larger than the open purchases is reported", () => {
  const result = allocatePaymentFifo(
    [{ id: "p1", purchaseDate: "2026-11-01", remainingPaise: R(1000) }],
    R(1400),
  );

  assert.deepEqual(result.allocations, [
    { purchaseId: "p1", amountPaise: R(1000) },
  ]);
  assert.equal(result.unallocatedPaise, R(400));
});

test("allocation: zero is rejected", () => {
  assert.throws(
    () => allocatePaymentFifo([], 0),
    AccountingError,
  );
});

test("payment validation: partial is allowed, the last rupee is allowed", () => {
  assert.deepEqual(validateVendorPaymentAmount(R(6000), R(1)), { ok: true });
  assert.deepEqual(validateVendorPaymentAmount(R(6000), R(6000)), { ok: true });
});

test("payment validation: over, zero, negative and settled are refused", () => {
  assert.equal(validateVendorPaymentAmount(R(6000), R(6001)).ok, false);
  assert.equal(validateVendorPaymentAmount(R(6000), 0).ok, false);
  assert.equal(validateVendorPaymentAmount(R(6000), R(-100)).ok, false);
  assert.equal(validateVendorPaymentAmount(0, R(100)).ok, false);
  assert.equal(validateVendorPaymentAmount(R(-500), R(100)).ok, false);
});

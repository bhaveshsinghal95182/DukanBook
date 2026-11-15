import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AccountingError,
  calculateAccountBalances,
  calculateCashSales,
  calculateClosingCih,
  calculateDenominationTotal,
  calculateSuggestedSurplus,
} from "../index";

const R = (rupees: number): number => Math.round(rupees * 100);

test("balances: openings only", () => {
  const balances = calculateAccountBalances(
    { drawerPaise: R(3000), cihPaise: R(100000), upiPaise: R(0) },
    [],
  );
  assert.equal(balances.drawerPaise, R(3000));
  assert.equal(balances.cihPaise, R(100000));
  assert.equal(balances.totalPhysicalCashPaise, R(103000));
});

test("balances: in and out movements on every account", () => {
  const balances = calculateAccountBalances(
    { drawerPaise: R(3000), cihPaise: R(100000), upiPaise: R(0) },
    [
      { type: "cash_sale", amountPaise: R(2000), account: "drawer", direction: "in" },
      { type: "expense_payment", amountPaise: R(500), account: "drawer", direction: "out" },
      { type: "vendor_payment", amountPaise: R(4000), account: "cih", direction: "out" },
      { type: "upi_sale", amountPaise: R(5000), account: "upi", direction: "in" },
      { type: "other_out", amountPaise: R(100), account: "upi", direction: "out" },
    ],
  );
  assert.equal(balances.drawerPaise, R(4500));
  assert.equal(balances.cihPaise, R(96000));
  assert.equal(balances.upiPaise, R(4900));
});

test("balances: reversal movements cancel their originals", () => {
  const balances = calculateAccountBalances(
    { drawerPaise: R(3000), cihPaise: 0, upiPaise: 0 },
    [
      { type: "expense_payment", amountPaise: R(500), account: "drawer", direction: "out" },
      { type: "expense_reversal", amountPaise: R(500), account: "drawer", direction: "in" },
    ],
  );
  assert.equal(balances.drawerPaise, R(3000));
});

test("balances: transfers never change total physical cash", () => {
  const balances = calculateAccountBalances(
    { drawerPaise: R(5000), cihPaise: R(90000), upiPaise: R(2000) },
    [
      { type: "transfer", amountPaise: R(2000), sourceAccount: "drawer", destinationAccount: "cih" },
      { type: "transfer", amountPaise: R(500), sourceAccount: "cih", destinationAccount: "drawer" },
    ],
  );
  assert.equal(balances.drawerPaise, R(3500));
  assert.equal(balances.cihPaise, R(91500));
  assert.equal(balances.totalPhysicalCashPaise, R(95000));
});

test("balances: rejects malformed movements", () => {
  assert.throws(
    () =>
      calculateAccountBalances(
        { drawerPaise: 0, cihPaise: 0, upiPaise: 0 },
        [{ type: "transfer", amountPaise: R(100), sourceAccount: "drawer", destinationAccount: "drawer" }],
      ),
    AccountingError,
  );
  assert.throws(
    () =>
      calculateAccountBalances(
        { drawerPaise: 0, cihPaise: 0, upiPaise: 0 },
        [{ type: "expense_payment", amountPaise: R(100) }],
      ),
    AccountingError,
  );
  assert.throws(
    () =>
      calculateAccountBalances(
        { drawerPaise: 0, cihPaise: 0, upiPaise: 0 },
        [{ type: "cash_sale", amountPaise: 10.5, account: "drawer", direction: "in" }],
      ),
    AccountingError,
  );
  assert.throws(
    () =>
      calculateAccountBalances(
        { drawerPaise: -1, cihPaise: 0, upiPaise: 0 },
        [],
      ),
    AccountingError,
  );
});

test("cash sales: other cash in and out are handled", () => {
  const result = calculateCashSales({
    openingDrawerPaise: R(3000),
    closingDrawerCountedPaise: R(3500),
    drawerExpensesPaise: 0,
    drawerVendorPaymentsPaise: 0,
    transfersOutPaise: 0,
    transfersInPaise: 0,
    otherCashInPaise: R(500),
    otherCashOutPaise: R(200),
  });
  // 3500 − 3000 − 500 + 200 = 200
  assert.equal(result.cashSalesPaise, R(200));
});

test("cash sales: drawer vendor payments are added back", () => {
  const result = calculateCashSales({
    openingDrawerPaise: R(3000),
    closingDrawerCountedPaise: R(4000),
    drawerExpensesPaise: 0,
    drawerVendorPaymentsPaise: R(1000),
    transfersOutPaise: 0,
    transfersInPaise: 0,
    otherCashInPaise: 0,
    otherCashOutPaise: 0,
  });
  assert.equal(result.cashSalesPaise, R(2000));
});

test("cash sales: rejects invalid inputs", () => {
  assert.throws(
    () =>
      calculateCashSales({
        openingDrawerPaise: -100,
        closingDrawerCountedPaise: 0,
        drawerExpensesPaise: 0,
        drawerVendorPaymentsPaise: 0,
        transfersOutPaise: 0,
        transfersInPaise: 0,
        otherCashInPaise: 0,
        otherCashOutPaise: 0,
      }),
    AccountingError,
  );
});

test("CIH: can go negative and reports it", () => {
  const result = calculateClosingCih({
    openingCihPaise: R(100),
    transfersInPaise: 0,
    transfersOutPaise: 0,
    cihExpensesPaise: R(500),
    cihVendorPaymentsPaise: 0,
    otherAdditionsPaise: 0,
    otherWithdrawalsPaise: 0,
  });
  assert.equal(result.closingCihPaise, R(-400));
  assert.equal(result.isNegative, true);
});

test("denominations: multiply and sum", () => {
  const total = calculateDenominationTotal([
    { denominationPaise: 10_000, quantity: 12 }, // ₹100 × 12
    { denominationPaise: 50_000, quantity: 4 }, // ₹500 × 4
    { denominationPaise: 1_000, quantity: 0 },
  ]);
  assert.equal(total, R(3200));
});

test("denominations: rejects fractional quantities", () => {
  assert.throws(
    () =>
      calculateDenominationTotal([
        { denominationPaise: 10_000, quantity: 1.5 },
      ]),
    AccountingError,
  );
});

test("surplus: zero float difference", () => {
  const result = calculateSuggestedSurplus({
    closingDrawerPaise: R(3000),
    targetFloatPaise: R(3000),
  });
  assert.equal(result.suggestedSurplusPaise, 0);
  assert.equal(result.isShortfall, false);
});

test("paise precision: no floating point drift", () => {
  // 0.1 + 0.2 style values would drift as floats; in paise they cannot.
  const result = calculateCashSales({
    openingDrawerPaise: 10,
    closingDrawerCountedPaise: 35,
    drawerExpensesPaise: 5,
    drawerVendorPaymentsPaise: 0,
    transfersOutPaise: 0,
    transfersInPaise: 0,
    otherCashInPaise: 0,
    otherCashOutPaise: 0,
  });
  assert.equal(result.cashSalesPaise, 30);
});

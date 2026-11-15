import assert from "node:assert/strict";
import { test } from "node:test";

import { calculateDrawerDay, calculateSalesPaise } from "../drawer-day";

const R = (rupees: number): number => Math.round(rupees * 100);

test("CIH3 is CIH1 plus CIH2, never a third entered amount", () => {
  const totals = calculateDrawerDay({
    closingDrawerPaise: R(4200),
    cih1Paise: R(1000),
    cih2Paise: R(2500),
  });

  assert.equal(totals.cih3Paise, R(3500));
});

test("an empty CIH set is zero, not a missing value", () => {
  const totals = calculateDrawerDay({
    closingDrawerPaise: R(0),
    cih1Paise: 0,
    cih2Paise: 0,
  });

  assert.equal(totals.cih3Paise, 0);
});

test("rejects a negative amount", () => {
  assert.throws(() =>
    calculateDrawerDay({
      closingDrawerPaise: R(900),
      cih1Paise: R(-1),
      cih2Paise: 0,
    }),
  );
});

test("rejects paise that are not whole numbers", () => {
  assert.throws(() =>
    calculateDrawerDay({
      closingDrawerPaise: R(900),
      cih1Paise: 10.5,
      cih2Paise: 0,
    }),
  );
});

test("a closing drawer is optional data, not part of CIH3", () => {
  const totals = calculateDrawerDay({
    closingDrawerPaise: R(0),
    cih1Paise: R(5000),
    cih2Paise: R(200),
  });

  assert.equal(totals.cih3Paise, R(5200));
});

test("sales: CIH3 growth plus the day's expenses", () => {
  const sales = calculateSalesPaise({
    todayCih3Paise: R(4000),
    previousCih3Paise: R(3000),
    expensesPaise: R(500),
  });

  assert.equal(sales, R(1500));
});

test("sales: the first day compares against zero", () => {
  const sales = calculateSalesPaise({
    todayCih3Paise: R(4000),
    previousCih3Paise: 0,
    expensesPaise: R(1000),
  });

  assert.equal(sales, R(5000));
});

test("sales: a drop in cash in hand shows as negative sales", () => {
  const sales = calculateSalesPaise({
    todayCih3Paise: R(2000),
    previousCih3Paise: R(5000),
    expensesPaise: R(100),
  });

  assert.equal(sales, R(-2900));
});

test("sales: rejects negative inputs", () => {
  assert.throws(() =>
    calculateSalesPaise({
      todayCih3Paise: R(100),
      previousCih3Paise: -1,
      expensesPaise: 0,
    }),
  );
});

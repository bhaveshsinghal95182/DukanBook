import assert from "node:assert/strict";
import { test } from "node:test";

import {
  dbToPaise,
  formatPaise,
  parseRupeeInput,
  paiseToDb,
} from "../../money";

test("parseRupeeInput: rupees to paise", () => {
  assert.equal(parseRupeeInput("1150"), 115000);
  assert.equal(parseRupeeInput("1,150"), 115000);
  assert.equal(parseRupeeInput("₹1,150"), 115000);
  assert.equal(parseRupeeInput("0.5"), 50);
  assert.equal(parseRupeeInput("1."), 100);
  assert.equal(parseRupeeInput("12.34"), 1234);
  assert.equal(parseRupeeInput(""), null);
  assert.equal(parseRupeeInput("."), null);
  assert.equal(parseRupeeInput("abc"), null);
  assert.equal(parseRupeeInput("-500"), null);
  assert.equal(parseRupeeInput("1.234"), null);
});

test("paiseToDb / dbToPaise: exact round trips", () => {
  for (const paise of [0, 1, 5, 99, 100, 115000, 9999999900]) {
    assert.equal(dbToPaise(paiseToDb(paise)), paise);
  }
  assert.equal(paiseToDb(1234), "12.34");
  assert.equal(paiseToDb(100), "1.00");
  assert.equal(dbToPaise("123.45"), 12345);
  assert.equal(dbToPaise("123"), 12300);
  assert.equal(dbToPaise("123.4"), 12340);
  assert.equal(dbToPaise(null), null);
  assert.throws(() => dbToPaise("abc"));
});

test("formatPaise: Indian grouping, paise only when present", () => {
  assert.equal(formatPaise(115000), "₹1,150");
  assert.equal(formatPaise(115050), "₹1,150.50");
  assert.equal(formatPaise(5), "₹0.05");
  assert.equal(formatPaise(0), "₹0");
  assert.equal(formatPaise(-65000), "-₹650");
  assert.equal(formatPaise(10000000), "₹1,00,000");
});

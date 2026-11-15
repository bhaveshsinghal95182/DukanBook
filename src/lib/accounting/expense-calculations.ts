import type { Paise } from "../money";
import type { PaymentSource } from "./types";
import { assertNonNegative, assertPaise } from "./cash-calculations";

/** Integer-safe sum. Throws on any non-integer or unsafe value. */
export function sumPaise(values: readonly number[]): Paise {
  let total = 0;
  for (const value of values) {
    total += assertNonNegative(value, "amount");
  }
  return assertPaise(total, "sum");
}

export interface ExpenseLike {
  amountPaise: Paise;
  paymentSource: PaymentSource;
  status: "paid" | "unpaid";
}

export interface ExpenseTotalsBySource {
  drawerPaise: Paise;
  cihPaise: Paise;
  unpaidPaise: Paise;
  totalPaidPaise: Paise;
}

/**
 * Splits expenses by the account they were paid from. Unpaid expenses
 * are counted separately — they are incurred costs, not cash outflows.
 */
export function calculateExpenseTotals(
  expenses: readonly ExpenseLike[],
): ExpenseTotalsBySource {
  let drawer = 0;
  let cih = 0;
  let unpaid = 0;

  for (const expense of expenses) {
    const amount = assertNonNegative(expense.amountPaise, "expense amount");
    if (expense.status === "unpaid") {
      unpaid += amount;
      continue;
    }
    if (expense.paymentSource === "drawer") drawer += amount;
    else cih += amount;
  }

  return {
    drawerPaise: assertPaise(drawer, "drawer expenses"),
    cihPaise: assertPaise(cih, "CIH expenses"),
    unpaidPaise: assertPaise(unpaid, "unpaid expenses"),
    totalPaidPaise: assertPaise(drawer + cih, "paid expenses"),
  };
}

export interface CategoryAmountLike {
  categoryId: string;
  amountPaise: Paise;
}

export interface CategoryTotal {
  categoryId: string;
  count: number;
  totalPaise: Paise;
}

/** Category-wise totals, largest first. Used by summaries and charts. */
export function groupAmountsByCategory(
  items: readonly CategoryAmountLike[],
): CategoryTotal[] {
  const totals = new Map<string, CategoryTotal>();

  for (const item of items) {
    const amount = assertNonNegative(item.amountPaise, "category amount");
    const existing = totals.get(item.categoryId);
    if (existing) {
      existing.count += 1;
      existing.totalPaise = assertPaise(
        existing.totalPaise + amount,
        "category total",
      );
    } else {
      totals.set(item.categoryId, {
        categoryId: item.categoryId,
        count: 1,
        totalPaise: amount,
      });
    }
  }

  return [...totals.values()].sort((a, b) => b.totalPaise - a.totalPaise);
}

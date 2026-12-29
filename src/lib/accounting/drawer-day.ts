import type { Paise } from "../money";
import { assertNonNegative, assertPaise } from "./guards";

/**
 * The day sheet as it is entered by hand: the closing drawer count and the
 * two cash-in-hand piles.
 *
 * How the closing drawer is split: some of it is floating cash (the "ghost
 * cash") that carries over to the next day's opening drawer and is never
 * recorded, the ₹500 multiples come out into CIH1, and the smaller notes
 * come out into CIH2. CIH1 and CIH2 are the running totals of those two
 * piles, so CIH3 — the total cash in hand — is always their sum.
 */
export interface DrawerDayValues {
  closingDrawerPaise: Paise;
  cih1Paise: Paise;
  cih2Paise: Paise;
}

export interface DrawerDayTotals {
  /** CIH1 + CIH2 — the total cash in hand after the day. */
  cih3Paise: Paise;
}

/** Totals for one drawer sheet. Every input is validated, none is clamped. */
export function calculateDrawerDay(input: DrawerDayValues): DrawerDayTotals {
  assertNonNegative(input.closingDrawerPaise, "closing drawer");
  const cih1 = assertNonNegative(input.cih1Paise, "CIH1");
  const cih2 = assertNonNegative(input.cih2Paise, "CIH2");

  return { cih3Paise: assertPaise(cih1 + cih2, "CIH3") };
}

export interface DaySalesValues {
  /** Today's CIH3, i.e. today's CIH1 + CIH2. */
  todayCih3Paise: Paise;
  /** CIH3 of the previous saved day, or the starting CIH before the first day. */
  previousCih3Paise: Paise;
  /** Everything spent on this day, personal and shop together. */
  expensesPaise: Paise;
}

/**
 * What the shop sold today: the growth in cash in hand plus everything
 * that was spent. Every rupee that left as an expense is added back, so
 * the result accounts for all the money once the expenses are recorded.
 */
export function calculateSalesPaise(input: DaySalesValues): Paise {
  const today = assertNonNegative(input.todayCih3Paise, "today's CIH3");
  const previous = assertNonNegative(
    input.previousCih3Paise,
    "previous day's CIH3",
  );
  const expenses = assertNonNegative(input.expensesPaise, "expenses");

  return assertPaise(today - previous + expenses, "sales");
}

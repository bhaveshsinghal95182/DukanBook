# The accounting engine

The book is a day sheet. It saves the closing drawer count and two cash-in-hand
piles per business day. Everything else is derived.

```
CIH3  = CIH1 + CIH2
sales = CIH3 − previous CIH3 + expenses
```

CIH3 is never entered or stored. The closing drawer is what the notes and coins
in the drawer add up to; the floating "ghost cash" that carries over to the next
day is not recorded. The previous CIH3 is the last saved day before this one, or
the starting cash in hand from Settings when this is the first day.

## Files

| File | What it holds |
| --- | --- |
| `drawer-day.ts` | `calculateDrawerDay` (CIH3) and `calculateSalesPaise` (sales) |
| `guards.ts` | `assertPaise`, `assertNonNegative`, `AccountingError` |
| `test/` | unit tests for the two calculations and the money converters |

Nothing in this folder imports React, Next.js or the database. The browser runs
the same functions while the user types that the server runs when the day is
saved.

## Money

Money is an integer number of paise (`1_000` = ₹10). There is no float
arithmetic in this folder, so `₹0.10 + ₹0.20` cannot drift.

`Paise` is a plain `number` holding whole paise. `assertPaise` rejects anything
that is not a safe integer, and `assertNonNegative` also rejects negatives. A
bad amount throws an `AccountingError` instead of returning a wrong total.

Conversion lives in `src/lib/money.ts`, at the edges only:

| Direction | Function |
| --- | --- |
| typed rupees → paise | `parseRupeeInput("3,000.50")` |
| Postgres `numeric` → paise | `dbToPaise("3000.50")` |
| paise → Postgres `numeric` | `paiseToDb(300050)` |
| display | `formatPaise(300050)` → `₹3,000.50` |

## Why a negative sale is allowed

If CIH3 drops by ₹2,000 and the day had ₹100 of expenses, the formula returns
−₹2,900. That is not a bug: it means the day's cash does not reconcile. The
screens show it in the danger tone so it can be corrected on the day sheet.

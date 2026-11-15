# The accounting engine

> **Current phase — the simple drawer sheet.** The app saves four numbers per
> day: opening drawer, closing drawer, CIH1 and CIH2. CIH3 is never entered; it
> is always CIH1 + CIH2, the total cash in hand. The closing drawer is split
> into floating "ghost cash" (which carries over to the next opening drawer and
> is not recorded), the ₹500 multiples that become CIH1, and the smaller notes
> that become CIH2. A day's sales are `CIH3 − previous CIH3 + expenses`, so
> every rupee is accounted for once all expenses are recorded. Purchases and UPI
> are not part of the day sheet; the sections below describe the older ledger
> engine, which is still in the codebase and will be wired back in as those
> variables return.

Pure functions for every rupee the shop counts. Nothing here imports React,
Next.js or the database. Inputs are typed values, outputs are numbers, and the
same function runs in the browser while the user types and on the server when
the day is saved.

Money is an integer number of paise (`1_000` = ₹10). There is no float
arithmetic in this folder, so `₹0.10 + ₹0.20` cannot drift.

## 1. Money and precision

`Paise` is a plain `number` holding whole paise. `assertPaise` rejects anything
that is not a safe integer, and `assertNonNegative` also rejects negatives.

Every public function validates its inputs. A bad amount throws an
`AccountingError` with a code (`invalid_paise`, `negative_amount`,
`invalid_transfer`, …) instead of quietly returning a wrong total.

Conversion happens in `src/lib/money.ts`, at the edges only:

| Direction | Function |
| --- | --- |
| typed rupees → paise | `parseRupeeInput("3,000.50")` |
| Postgres `numeric` → paise | `dbToPaise("3000.50")` |
| paise → Postgres `numeric` | `paiseToDb(300050)` |
| display | `formatPaise(300050)` → `₹3,000.50` |

## 2. Three accounts, one ledger

The shop keeps three independent balances:

| Account | Holds | Touched by |
| --- | --- | --- |
| `drawer` | the operating float, notes and coins | expenses, vendor payments, transfers, cash sales, other in/out |
| `cih` | accumulated cash in hand | expenses, vendor payments, transfers, other in/out |
| `upi` | bank / UPI money | UPI sales and explicit UPI adjustments only |

UPI never touches physical cash. A transfer moves money only between `drawer`
and `cih`, and the engine rejects a transfer that names the same account twice
or names `upi` at all.

`cash_movements` is the source of truth. A balance is never cached and never
edited in place: it is the opening balance plus every movement up to the date
being looked at.

## 3. How a balance is derived

`calculateAccountBalances(openings, movements)` walks the ledger once.

- A `transfer` row names `sourceAccount` and `destinationAccount` and has no
  single `account`/`direction`. Money leaves one and arrives in the other.
- Every other row names `account` and `direction` (`in` or `out`).
- The two shapes are mutually exclusive. A row that mixes them throws.

The function returns `drawerPaise`, `cihPaise`, `upiPaise`, plus
`totalPhysicalCashPaise` (drawer + CIH) and `totalWithUpiPaise` (all three).

`calculateTotalPhysicalCash` exists so callers can assert the invariant that a
transfer never changes total physical cash.

## 4. Cash sales

Cash sales are what the drawer can prove. The count is the starting point, and
every recorded movement is added back or taken away:

```
cash sales = counted drawer
           − opening drawer
           + expenses paid from the drawer
           + vendor payments paid from the drawer
           + transfers out of the drawer (before the count)
           − transfers into the drawer (before the count)
           − other cash in
           + other cash out
```

`calculateCashSales` returns the figure and `isNegative`. It does not clamp.

A negative result means the drawer cannot be explained by the recorded
movements: a missing expense, an unrecorded transfer, or a counting mistake.
The day is stored as a negative number and flagged `needs_review`. The ledger
still has to match the physical count, so the posting is written as an outflow
(see section 10).

## 5. Closing CIH

```
closing CIH = opening CIH
            + transfers in (drawer → CIH)
            − transfers out (CIH → drawer)
            − expenses paid from CIH
            − vendor payments paid from CIH
            + other additions
            − other withdrawals
```

`calculateClosingCih` reports `isNegative` rather than hiding it. A negative CIH
means more was paid out than the fund held, and the day needs review.

## 6. Closing bank / UPI

```
closing UPI = opening UPI
            + UPI sales
            + other additions
            − other withdrawals
```

No cash movement reaches this formula. `calculateClosingUpi` returns the closing
figure and `isNegative`.

## 7. Expenses

An expense is either `paid` or `unpaid`.

- `paid` expenses reduce the account named in `paymentSource` (`drawer` or
  `cih`) on `paid_on`.
- `unpaid` expenses are recorded but move no cash. Marking one paid writes the
  cash movement on that date.
- `upi` is not a valid expense source. The type system says so.

`calculateExpenseTotals` splits a list into drawer, CIH, unpaid and total paid.
Unpaid money is an incurred cost, not an outflow, so it is kept out of the cash
totals.

`groupAmountsByCategory` totals expenses per category and sorts largest first.
It is what the monthly report charts.

## 8. Vendor credit

A credit purchase raises what the shop owes and moves no cash. A payment lowers
the liability and takes money from the drawer or CIH. They are separate records,
and a payment can be partial.

```
outstanding = credit received − payments made
```

`calculateVendorOutstanding` sums non-voided purchases and payments. A negative
result means the vendor was overpaid and the shop holds a credit. It is returned
as-is so the UI can show it.

`allocatePaymentFifo(openPurchases, payment)` spreads a payment over the open
purchases, oldest first, and returns the allocations plus any unallocated
remainder. `validateVendorPaymentAmount` rejects zero, negative and
over-outstanding payments before anything is written.

## 9. The float and the surplus

The operating float is configurable. `DEFAULT_OPERATING_FLOAT_PAISE` (₹3,000) is
only the starting suggestion in settings; no formula reads it. A new day defaults
to the previous day's target float, and the user can change it per day.

```
suggested surplus = closing drawer − target float
```

`calculateSuggestedSurplus` returns a surplus or a shortfall, never both. The
suggestion is never executed automatically: the user chooses the amount to move
to CIH. A transfer is neither revenue nor an expense.

`calculateClosingDrawerAfterPostClose` gives the drawer the next day starts from:
the physical count, minus transfers out after counting, plus transfers in after
counting. `calculateDenominationTotal` turns the count sheet
(₹10/20/50/100/200/500 × quantity) into that physical total.

## 10. Statuses, corrections and review

A reconciliation is `draft`, `reconciled` or `needs_review`.

- **Draft** — the count is saved but nothing is posted. Editing is free.
- **Reconciled** — the day is finalized and posts `cash_sale` on the drawer and
  `upi_sale` on UPI. A later edit needs a `reopenReason`.
- **Needs review** — a day whose numbers no longer explain the ledger, or a day
  that was already finalized when a dated change landed on or before it.

`calculateReconciliation` runs the whole day in one call and returns cash sales,
UPI sales, total sales, closing CIH, closing UPI, closing drawer, the surplus,
and a `reviewReasons` list. A day is flagged when any of these is true:

- cash sales are negative,
- closing CIH is negative,
- closing UPI is negative,
- closing drawer is negative.

The ordering rule that matters: cash sales use only the transfers recorded
**before** the count. Closing CIH and closing drawer use **all** transfers,
including the surplus move made after counting. Counting happens first, then the
surplus leaves the drawer, so adding that move back into the sales formula would
invent revenue.

Corrections never hard-delete a financial row. A void stores a reason, writes the
opposite movement where cash was involved, and adds an audit row. Void and
re-enter replaces editing a financial field. Re-saving a finalized day updates
the two rows it owns; a day re-saved with zero sales removes its posting and
leaves an audit trail.

## Worked day

Opening drawer ₹3,000, opening CIH ₹1,00,000, opening UPI ₹0.

| Event | Account | Amount |
| --- | --- | --- |
| Electricity bill, paid | drawer out | ₹500 |
| Vendor payment, part payment | CIH out | ₹4,000 |
| Counted drawer at close | — | ₹3,500 |
| UPI collected | upi in | ₹500 |
| Surplus moved to CIH after counting | drawer → CIH | ₹500 |

```
cash sales  = 3,500 − 3,000 + 500 + 0 + 0 − 0 − 0 + 0 = ₹1,000
total sales = ₹1,000 cash + ₹500 UPI = ₹1,500
closing CIH = 1,00,000 − 4,000 + 500 = ₹96,500
closing UPI = ₹500
closing drawer = 3,500 − 500 = ₹3,000
surplus     = 3,500 − 3,000 = ₹500
```

## Invariants

1. A transfer never changes `totalPhysicalCashPaise`.
2. A credit purchase never changes any balance.
3. UPI money never enters a cash total.
4. Every balance is openings plus movements. Nothing is cached.
5. No financial record is hard-deleted.
6. Money is integer paise everywhere.

## Tests

```sh
pnpm test
```

`test/acceptance.test.ts` holds the PRD acceptance tests A–I.
`test/cash-calculations.test.ts` covers balances, transfers, reversals, the
denomination count, negative CIH and paise precision. `test/money.test.ts`
covers parsing, formatting and round trips.

Every case that failed during the build is in the suite: the post-close surplus
that must not become a sale, the negative count that must be flagged, the FIFO
allocation across two purchases, and the overpayment rejection.

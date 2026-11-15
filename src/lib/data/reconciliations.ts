import type { PoolClient } from "pg";

import {
  calculateDenominationTotal,
  calculateDrawerDay,
  calculateReconciliation,
  calculateSalesPaise,
  assertNonNegative,
  type AccountBalances,
  type Paise,
  type ReconciliationResult,
  type ReconciliationStatus,
} from "@/lib/accounting";
import { FinancialDataError, query, transaction } from "@/lib/db";
import { dbToPaise, paiseToDb } from "@/lib/money";
import { addDaysISO, isISODate, todayISO } from "@/lib/dates";

import { getBalancesBefore, insertMovement } from "./accounts";
import { getExpensesPaidOn } from "./expenses";
import { writeAudit } from "./audit";
import { flagReconciliationsFrom } from "./review";
import {
  getAccountOpenings,
  getStartingCihPaise,
  getSuggestedTargetFloatPaise,
} from "./settings";

export type MutationResult = { ok: true } | { ok: false; error: string };

export interface DenominationInput {
  denominationPaise: Paise;
  quantity: number;
}

export interface ReconciliationRecord {
  id: string;
  businessDate: string;
  status: ReconciliationStatus;
  reviewReason: string;
  notes: string;
  openingDrawerPaise: Paise;
  openingCihPaise: Paise;
  openingUpiPaise: Paise;
  targetFloatPaise: Paise;
  countedDrawerPaise: Paise;
  cashSalesPaise: Paise;
  upiSalesPaise: Paise;
  cashExpensesDrawerPaise: Paise;
  cashExpensesCihPaise: Paise;
  vendorPaymentsDrawerPaise: Paise;
  vendorPaymentsCihPaise: Paise;
  transfersOutPaise: Paise;
  transfersInPaise: Paise;
  otherCashInPaise: Paise;
  otherCashOutPaise: Paise;
  cih1Paise: Paise;
  cih2Paise: Paise;
  /** CIH1 + CIH2. Never entered; always derived. */
  cih3Paise: Paise;
  /** Everything spent on this day. */
  expensesPaise: Paise;
  /** CIH3 growth plus expenses: what the shop sold this day. */
  salesPaise: Paise;
  closingCihPaise: Paise;
  closingUpiPaise: Paise;
  closingDrawerPaise: Paise;
  suggestedSurplusPaise: Paise;
  shortfallPaise: Paise;
  finalizedAt: string | null;
  updatedAt: string;
  denominations: DenominationInput[];
}

type ReconciliationDbRow = {
  id: string;
  business_date: Date;
  status: ReconciliationStatus;
  review_reason: string;
  notes: string;
  opening_drawer: string;
  opening_cih: string;
  opening_upi: string;
  target_float: string;
  counted_drawer: string;
  cash_sales: string;
  upi_sales: string;
  cash_expenses_drawer: string;
  cash_expenses_cih: string;
  vendor_payments_drawer: string;
  vendor_payments_cih: string;
  transfers_out: string;
  transfers_in: string;
  other_cash_in: string;
  other_cash_out: string;
  cih1: string;
  cih2: string;
  cih3: string;
  closing_cih: string;
  closing_upi: string;
  closing_drawer: string;
  suggested_surplus: string;
  shortfall: string;
  finalized_at: Date | null;
  updated_at: Date;
  /** Joined in by the day queries: this day's expenses and the prior CIH3. */
  expenses_total?: string;
  prev_cih3?: string | null;
};

function isoDate(value: Date | string): string {
  return typeof value === "string" ? value : value.toISOString().slice(0, 10);
}

function toRecord(
  row: ReconciliationDbRow,
  denominations: DenominationInput[],
): ReconciliationRecord {
  const cih1 = dbToPaise(row.cih1) ?? 0;
  const cih2 = dbToPaise(row.cih2) ?? 0;
  const cih3 = cih1 + cih2;
  const expenses = dbToPaise(row.expenses_total) ?? 0;
  const previousCih3 = dbToPaise(row.prev_cih3) ?? 0;

  return {
    id: row.id,
    businessDate: isoDate(row.business_date),
    status: row.status,
    reviewReason: row.review_reason,
    notes: row.notes,
    openingDrawerPaise: dbToPaise(row.opening_drawer) ?? 0,
    openingCihPaise: dbToPaise(row.opening_cih) ?? 0,
    openingUpiPaise: dbToPaise(row.opening_upi) ?? 0,
    targetFloatPaise: dbToPaise(row.target_float) ?? 0,
    countedDrawerPaise: dbToPaise(row.counted_drawer) ?? 0,
    cashSalesPaise: dbToPaise(row.cash_sales) ?? 0,
    upiSalesPaise: dbToPaise(row.upi_sales) ?? 0,
    cashExpensesDrawerPaise: dbToPaise(row.cash_expenses_drawer) ?? 0,
    cashExpensesCihPaise: dbToPaise(row.cash_expenses_cih) ?? 0,
    vendorPaymentsDrawerPaise: dbToPaise(row.vendor_payments_drawer) ?? 0,
    vendorPaymentsCihPaise: dbToPaise(row.vendor_payments_cih) ?? 0,
    transfersOutPaise: dbToPaise(row.transfers_out) ?? 0,
    transfersInPaise: dbToPaise(row.transfers_in) ?? 0,
    otherCashInPaise: dbToPaise(row.other_cash_in) ?? 0,
    otherCashOutPaise: dbToPaise(row.other_cash_out) ?? 0,
    cih1Paise: cih1,
    cih2Paise: cih2,
    cih3Paise: cih3,
    expensesPaise: expenses,
    salesPaise: calculateSalesPaise({
      todayCih3Paise: cih3,
      previousCih3Paise: previousCih3,
      expensesPaise: expenses,
    }),
    closingCihPaise: dbToPaise(row.closing_cih) ?? 0,
    closingUpiPaise: dbToPaise(row.closing_upi) ?? 0,
    closingDrawerPaise: dbToPaise(row.closing_drawer) ?? 0,
    suggestedSurplusPaise: dbToPaise(row.suggested_surplus) ?? 0,
    shortfallPaise: dbToPaise(row.shortfall) ?? 0,
    finalizedAt: row.finalized_at ? row.finalized_at.toISOString() : null,
    updatedAt: row.updated_at.toISOString(),
    denominations,
  };
}

const RECONCILIATION_COLUMN_LIST = [
  "id",
  "business_date",
  "status",
  "review_reason",
  "notes",
  "opening_drawer",
  "opening_cih",
  "opening_upi",
  "target_float",
  "counted_drawer",
  "cash_sales",
  "upi_sales",
  "cash_expenses_drawer",
  "cash_expenses_cih",
  "vendor_payments_drawer",
  "vendor_payments_cih",
  "transfers_out",
  "transfers_in",
  "other_cash_in",
  "other_cash_out",
  "cih1",
  "cih2",
  "cih3",
  "closing_cih",
  "closing_upi",
  "closing_drawer",
  "suggested_surplus",
  "shortfall",
  "finalized_at",
  "updated_at",
];

const RECONCILIATION_COLUMNS = RECONCILIATION_COLUMN_LIST.join(", ");

/** The same columns, qualified so a query can join other tables. */
function columnsFor(alias: string): string {
  return RECONCILIATION_COLUMN_LIST.map((column) => `${alias}.${column}`).join(
    ", ",
  );
}

async function getDenominations(
  reconciliationId: string,
): Promise<DenominationInput[]> {
  const rows = await query<{ denomination: string; quantity: number }>(
    `select denomination, quantity
     from daily_cash_denominations
     where reconciliation_id = $1
     order by denomination`,
    [reconciliationId],
  );
  return rows.map((row) => ({
    denominationPaise: dbToPaise(row.denomination) ?? 0,
    quantity: row.quantity,
  }));
}

export async function getReconciliation(
  date: string,
): Promise<ReconciliationRecord | null> {
  const startingCihPaise = await getStartingCihPaise();
  const rows = await query<ReconciliationDbRow>(
    `select ${columnsFor("c")},
            coalesce((
              select sum(d.amount) from daily_expenses d
              where d.business_date = c.business_date and d.voided_at is null
            ), 0) as expenses_total,
            coalesce((
              select p.cih1 + p.cih2 from daily_cash_reconciliations p
              where p.business_date < c.business_date
              order by p.business_date desc
              limit 1
            ), $2) as prev_cih3
     from daily_cash_reconciliations c
     where c.business_date = $1`,
    [date, paiseToDb(startingCihPaise)],
  );
  if (!rows[0]) return null;
  const denominations = await getDenominations(rows[0].id);
  return toRecord(rows[0], denominations);
}

export async function listReconciliations(
  limit = 120,
): Promise<ReconciliationRecord[]> {
  const startingCihPaise = await getStartingCihPaise();
  const rows = await query<ReconciliationDbRow>(
    `select base.*,
            coalesce(day_expenses.total, 0) as expenses_total,
            coalesce(
              lag(base.cih1 + base.cih2) over (order by base.business_date),
              $1
            ) as prev_cih3
     from (
       select ${RECONCILIATION_COLUMNS}
       from daily_cash_reconciliations
     ) base
     left join (
       select business_date, sum(amount) as total
       from daily_expenses
       where voided_at is null
       group by business_date
     ) day_expenses on day_expenses.business_date = base.business_date
     order by base.business_date desc
     limit ${Number.isInteger(limit) ? limit : 120}`,
    [paiseToDb(startingCihPaise)],
  );

  const records: ReconciliationRecord[] = [];
  for (const row of rows) {
    const denominations = await getDenominations(row.id);
    records.push(toRecord(row, denominations));
  }
  return records;
}

/**
 * CIH3 of the most recent day before `date`. A day with no day before it
 * is measured against the starting cash in hand, not against zero.
 */
export async function getPreviousCih3Paise(date: string): Promise<Paise> {
  const rows = await query<{ cih3: string | null }>(
    `select cih1 + cih2 as cih3
     from daily_cash_reconciliations
     where business_date < $1
     order by business_date desc
     limit 1`,
    [date],
  );
  if (rows[0]) return dbToPaise(rows[0].cih3) ?? 0;
  return getStartingCihPaise();
}

export interface SaveDrawerDayInput {
  date: string;
  closingDrawerPaise: Paise;
  cih1Paise: Paise;
  cih2Paise: Paise;
  notes?: string;
}

/**
 * Saves one day's drawer and cash in hand. The opening drawer is not asked
 * for and not stored as a real figure: what sits in the drawer in the
 * morning is the unrecorded ghost cash plus the small notes, so there is
 * nothing useful to enter. CIH3 is always CIH1 + CIH2. Saving the same date
 * again updates that day in place.
 */
export async function saveDrawerDay(
  input: SaveDrawerDayInput,
): Promise<MutationResult> {
  if (!isISODate(input.date) || input.date > todayISO()) {
    return { ok: false, error: "That date is not a valid business day." };
  }

  let totals;
  try {
    totals = calculateDrawerDay({
      closingDrawerPaise: input.closingDrawerPaise,
      cih1Paise: input.cih1Paise,
      cih2Paise: input.cih2Paise,
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Those numbers are not valid.",
    };
  }

  const notes = (input.notes ?? "").trim().slice(0, 1000);

  try {
    await transaction(async (client: PoolClient) => {
      const existing = await client.query<{ id: string }>(
        `select id from daily_cash_reconciliations
         where business_date = $1 for update`,
        [input.date],
      );

      if (existing.rows[0]) {
        await client.query(
          `update daily_cash_reconciliations
           set status = 'reconciled',
               opening_drawer = 0,
               opening_cih = 0,
               opening_upi = 0,
               target_float = 0,
               counted_drawer = $1,
               cash_sales = 0,
               upi_sales = 0,
               closing_cih = $2,
               closing_upi = 0,
               closing_drawer = $1,
               cih1 = $3,
               cih2 = $4,
               cih3 = $5,
               suggested_surplus = 0,
               shortfall = 0,
               review_reason = '',
               notes = $6,
               finalized_at = now(),
               finalized_by = 'owner',
               updated_at = now()
           where id = $7`,
          [
            paiseToDb(input.closingDrawerPaise),
            paiseToDb(totals.cih3Paise),
            paiseToDb(input.cih1Paise),
            paiseToDb(input.cih2Paise),
            paiseToDb(totals.cih3Paise),
            notes,
            existing.rows[0].id,
          ],
        );
      } else {
        await client.query(
          `insert into daily_cash_reconciliations (
             business_date, status, opening_drawer, opening_cih, opening_upi,
             target_float, counted_drawer, cash_sales, upi_sales,
             closing_cih, closing_upi, closing_drawer,
             cih1, cih2, cih3, notes,
             finalized_at, finalized_by
           ) values (
             $1, 'reconciled', 0, 0, 0,
             0, $2, 0, 0,
             $3, 0, $2,
             $4, $5, $6, $7,
             now(), 'owner'
           )`,
          [
            input.date,
            paiseToDb(input.closingDrawerPaise),
            paiseToDb(totals.cih3Paise),
            paiseToDb(input.cih1Paise),
            paiseToDb(input.cih2Paise),
            paiseToDb(totals.cih3Paise),
            notes,
          ],
        );
      }

      await writeAudit(client, {
        entityType: "drawer_sheet",
        entityId: input.date,
        action: existing.rows[0] ? "update" : "create",
        after: {
          date: input.date,
          closingDrawerPaise: input.closingDrawerPaise,
          cih1Paise: input.cih1Paise,
          cih2Paise: input.cih2Paise,
          cih3Paise: totals.cih3Paise,
        },
      });
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof FinancialDataError) {
      return { ok: false, error: error.message };
    }
    console.error("saveDrawerDay failed", error);
    return { ok: false, error: "Could not save the day. Try again." };
  }
}

/**
 * Everything that happened to cash on `date`, taken from the tables
 * that own the records. Expense and vendor-payment totals come from
 * their tables (voided rows excluded) so their ledger reversals are
 * never double counted; transfers and other cash come from the ledger.
 */
export interface DayAggregate {
  drawerExpensesPaise: Paise;
  cihExpensesPaise: Paise;
  drawerVendorPaymentsPaise: Paise;
  cihVendorPaymentsPaise: Paise;
  transfersOutPaise: Paise;
  transfersInPaise: Paise;
  postCloseTransfersOutPaise: Paise;
  postCloseTransfersInPaise: Paise;
  otherCashInPaise: Paise;
  otherCashOutPaise: Paise;
  otherCihInPaise: Paise;
  otherCihOutPaise: Paise;
  otherUpiInPaise: Paise;
  otherUpiOutPaise: Paise;
}

export async function getDayAggregate(date: string): Promise<DayAggregate> {
  const [expenses, payments, movements] = await Promise.all([
    getExpensesPaidOn(date),
    query<{ payment_source: string; amount: string }>(
      `select payment_source, amount
       from vendor_payments
       where payment_date = $1 and voided_at is null`,
      [date],
    ),
    query<{
      movement_type: string;
      account: string | null;
      source_account: string | null;
      amount: string;
      is_post_close: boolean;
    }>(
      `select movement_type, account, source_account, amount, is_post_close
       from cash_movements
       where movement_date = $1
         and movement_type in ('transfer', 'other_in', 'other_out')`,
      [date],
    ),
  ]);

  let drawerExpenses = 0;
  let cihExpenses = 0;
  for (const expense of expenses) {
    if (expense.paymentSource === "drawer") drawerExpenses += expense.amountPaise;
    else cihExpenses += expense.amountPaise;
  }

  let drawerVendorPayments = 0;
  let cihVendorPayments = 0;
  for (const row of payments) {
    const amount = dbToPaise(row.amount) ?? 0;
    if (row.payment_source === "drawer") drawerVendorPayments += amount;
    else cihVendorPayments += amount;
  }

  const aggregate: DayAggregate = {
    drawerExpensesPaise: drawerExpenses,
    cihExpensesPaise: cihExpenses,
    drawerVendorPaymentsPaise: drawerVendorPayments,
    cihVendorPaymentsPaise: cihVendorPayments,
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

  for (const row of movements) {
    const amount = dbToPaise(row.amount) ?? 0;
    if (row.movement_type === "transfer") {
      const isPostClose = row.is_post_close;
      if (row.source_account === "drawer") {
        if (isPostClose) aggregate.postCloseTransfersOutPaise += amount;
        else aggregate.transfersOutPaise += amount;
      } else {
        if (isPostClose) aggregate.postCloseTransfersInPaise += amount;
        else aggregate.transfersInPaise += amount;
      }
      continue;
    }

    const isIn = row.movement_type === "other_in";
    if (row.account === "drawer") {
      if (isIn) aggregate.otherCashInPaise += amount;
      else aggregate.otherCashOutPaise += amount;
    } else if (row.account === "cih") {
      if (isIn) aggregate.otherCihInPaise += amount;
      else aggregate.otherCihOutPaise += amount;
    } else {
      if (isIn) aggregate.otherUpiInPaise += amount;
      else aggregate.otherUpiOutPaise += amount;
    }
  }

  return aggregate;
}

export interface ReconciliationView {
  date: string;
  configured: boolean;
  openings: AccountBalances | null;
  aggregate: DayAggregate;
  record: ReconciliationRecord | null;
  suggestedTargetFloatPaise: Paise;
}

/** Everything the close-day screen needs before the user types anything. */
export async function getReconciliationView(
  date: string,
): Promise<ReconciliationView> {
  const [openings, aggregate, record, suggestedFloat] = await Promise.all([
    getBalancesBefore(date),
    getDayAggregate(date),
    getReconciliation(date),
    getSuggestedTargetFloatPaise(date),
  ]);

  const openingsExist = await getAccountOpenings();

  return {
    date,
    configured: openingsExist !== null,
    openings,
    aggregate,
    record,
    suggestedTargetFloatPaise: suggestedFloat,
  };
}

export interface SaveReconciliationInput {
  date: string;
  denominations: DenominationInput[];
  upiSalesPaise: Paise;
  targetFloatPaise: Paise;
  notes?: string;
  finalize: boolean;
  /** Required when re-saving a day that was already finalized. */
  reopenReason?: string;
}

export interface SaveReconciliationResult {
  ok: boolean;
  error?: string;
  status?: ReconciliationStatus;
  result?: ReconciliationResult;
}

export async function saveReconciliation(
  input: SaveReconciliationInput,
): Promise<SaveReconciliationResult> {
  if (!isISODate(input.date) || input.date > todayISO()) {
    return { ok: false, error: "That date is not a valid business day." };
  }

  let countedDrawerPaise: Paise;
  try {
    countedDrawerPaise = calculateDenominationTotal(input.denominations);
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "The count is not valid.",
    };
  }

  const openings = await getAccountOpenings();
  if (!openings) {
    return {
      ok: false,
      error: "Set the opening balances in Settings before closing a day.",
    };
  }

  const balancesBefore = await getBalancesBefore(input.date);
  if (!balancesBefore) {
    return { ok: false, error: "Opening balances are not configured." };
  }

  const aggregate = await getDayAggregate(input.date);

  let result: ReconciliationResult;
  try {
    result = calculateReconciliation({
      openingDrawerPaise: balancesBefore.drawerPaise,
      openingCihPaise: balancesBefore.cihPaise,
      openingUpiPaise: balancesBefore.upiPaise,
      countedDrawerPaise,
      targetFloatPaise: assertNonNegative(
        input.targetFloatPaise,
        "target float",
      ),
      upiSalesPaise: assertNonNegative(input.upiSalesPaise, "UPI sales"),
      drawerExpensesPaise: aggregate.drawerExpensesPaise,
      cihExpensesPaise: aggregate.cihExpensesPaise,
      drawerVendorPaymentsPaise: aggregate.drawerVendorPaymentsPaise,
      cihVendorPaymentsPaise: aggregate.cihVendorPaymentsPaise,
      transfersOutPaise: aggregate.transfersOutPaise,
      transfersInPaise: aggregate.transfersInPaise,
      postCloseTransfersOutPaise: aggregate.postCloseTransfersOutPaise,
      postCloseTransfersInPaise: aggregate.postCloseTransfersInPaise,
      otherCashInPaise: aggregate.otherCashInPaise,
      otherCashOutPaise: aggregate.otherCashOutPaise,
      otherCihInPaise: aggregate.otherCihInPaise,
      otherCihOutPaise: aggregate.otherCihOutPaise,
      otherUpiInPaise: aggregate.otherUpiInPaise,
      otherUpiOutPaise: aggregate.otherUpiOutPaise,
    });
  } catch (error) {
    if (error instanceof FinancialDataError || error instanceof Error) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "The reconciliation numbers are not valid." };
  }

  const status: ReconciliationStatus = input.finalize
    ? result.needsReview
      ? "needs_review"
      : "reconciled"
    : "draft";

  try {
    await transaction(async (client: PoolClient) => {
      const existing = await client.query<ReconciliationDbRow>(
        `select ${RECONCILIATION_COLUMNS}
         from daily_cash_reconciliations
         where business_date = $1 for update`,
        [input.date],
      );
      const existingRecord = existing.rows[0];

      if (
        existingRecord &&
        existingRecord.status === "reconciled" &&
        !input.reopenReason?.trim()
      ) {
        throw new FinancialDataError(
          "This day is already reconciled. Give a reason to reopen and correct it.",
          "needs_reopen_reason",
        );
      }

      if (existingRecord?.finalized_at && !input.finalize) {
        throw new FinancialDataError(
          "This day is already closed. Finalize again to correct it.",
          "already_finalized",
        );
      }

      let reconciliationId: string;
      if (existingRecord) {
        reconciliationId = existingRecord.id;
        await client.query(
          `update daily_cash_reconciliations
           set status = $1, opening_drawer = $2, opening_cih = $3, opening_upi = $4,
               target_float = $5, counted_drawer = $6, cash_sales = $7,
               upi_sales = $8, cash_expenses_drawer = $9, cash_expenses_cih = $10,
               vendor_payments_drawer = $11, vendor_payments_cih = $12,
               transfers_out = $13, transfers_in = $14,
               other_cash_in = $15, other_cash_out = $16,
               closing_cih = $17, closing_upi = $18, closing_drawer = $19,
               suggested_surplus = $20, shortfall = $21,
               review_reason = $22, notes = $23,
               finalized_at = case when $24 then now() else finalized_at end,
               finalized_by = case when $24 then 'owner' else finalized_by end,
               updated_at = now()
           where id = $25`,
          [
            status,
            paiseToDb(balancesBefore.drawerPaise),
            paiseToDb(balancesBefore.cihPaise),
            paiseToDb(balancesBefore.upiPaise),
            paiseToDb(input.targetFloatPaise),
            paiseToDb(countedDrawerPaise),
            paiseToDb(result.cashSales.cashSalesPaise),
            paiseToDb(result.upiSalesPaise),
            paiseToDb(aggregate.drawerExpensesPaise),
            paiseToDb(aggregate.cihExpensesPaise),
            paiseToDb(aggregate.drawerVendorPaymentsPaise),
            paiseToDb(aggregate.cihVendorPaymentsPaise),
            paiseToDb(aggregate.transfersOutPaise),
            paiseToDb(aggregate.transfersInPaise),
            paiseToDb(aggregate.otherCashInPaise),
            paiseToDb(aggregate.otherCashOutPaise),
            paiseToDb(result.closingCih.closingCihPaise),
            paiseToDb(result.closingUpi.closingUpiPaise),
            paiseToDb(result.closingDrawerPaise),
            paiseToDb(result.surplus.suggestedSurplusPaise),
            paiseToDb(result.surplus.shortfallPaise),
            result.needsReview ? result.reviewReasons.join(" ") : "",
            (input.notes ?? "").trim().slice(0, 1000),
            input.finalize,
            reconciliationId,
          ],
        );
      } else {
        const inserted = await client.query<{ id: string }>(
          `insert into daily_cash_reconciliations (
             business_date, status, opening_drawer, opening_cih, opening_upi,
             target_float, counted_drawer, cash_sales, upi_sales,
             cash_expenses_drawer, cash_expenses_cih,
             vendor_payments_drawer, vendor_payments_cih,
             transfers_out, transfers_in, other_cash_in, other_cash_out,
             closing_cih, closing_upi, closing_drawer,
             suggested_surplus, shortfall, review_reason, notes,
             finalized_at, finalized_by
           ) values (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
             $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24,
             case when $25 then now() end,
             case when $25 then 'owner' end
           )
           returning id`,
          [
            input.date,
            status,
            paiseToDb(balancesBefore.drawerPaise),
            paiseToDb(balancesBefore.cihPaise),
            paiseToDb(balancesBefore.upiPaise),
            paiseToDb(input.targetFloatPaise),
            paiseToDb(countedDrawerPaise),
            paiseToDb(result.cashSales.cashSalesPaise),
            paiseToDb(result.upiSalesPaise),
            paiseToDb(aggregate.drawerExpensesPaise),
            paiseToDb(aggregate.cihExpensesPaise),
            paiseToDb(aggregate.drawerVendorPaymentsPaise),
            paiseToDb(aggregate.cihVendorPaymentsPaise),
            paiseToDb(aggregate.transfersOutPaise),
            paiseToDb(aggregate.transfersInPaise),
            paiseToDb(aggregate.otherCashInPaise),
            paiseToDb(aggregate.otherCashOutPaise),
            paiseToDb(result.closingCih.closingCihPaise),
            paiseToDb(result.closingUpi.closingUpiPaise),
            paiseToDb(result.closingDrawerPaise),
            paiseToDb(result.surplus.suggestedSurplusPaise),
            paiseToDb(result.surplus.shortfallPaise),
            result.needsReview ? result.reviewReasons.join(" ") : "",
            (input.notes ?? "").trim().slice(0, 1000),
            input.finalize,
          ],
        );
        reconciliationId = inserted.rows[0].id;
      }

      // The count is part of this save; rewrite the rows for this day.
      await client.query(
        `delete from daily_cash_denominations where reconciliation_id = $1`,
        [reconciliationId],
      );
      for (const entry of input.denominations) {
        if (entry.quantity <= 0) continue;
        await client.query(
          `insert into daily_cash_denominations (reconciliation_id, denomination, quantity)
           values ($1, $2, $3)`,
          [reconciliationId, paiseToDb(entry.denominationPaise), entry.quantity],
        );
      }

      // Posting: only a finalized day owns ledger rows. A first draft
      // save posts nothing. Re-saving a finalized day updates its
      // postings so the ledger follows the corrected numbers.
      const wasFinalized = Boolean(existingRecord?.finalized_at);
      if (input.finalize || wasFinalized) {
        await syncPostedSales(client, {
          reconciliationId,
          date: input.date,
          cashSalesPaise: result.cashSales.cashSalesPaise,
          upiSalesPaise: result.upiSalesPaise,
        });
      }

      await writeAudit(client, {
        entityType: "reconciliation",
        entityId: reconciliationId,
        action: input.finalize ? "finalize" : "save_draft",
        reason: input.reopenReason?.trim() || undefined,
        before: existingRecord ? toRecord(existingRecord, []) : undefined,
        after: {
          date: input.date,
          status,
          countedDrawerPaise,
          cashSalesPaise: result.cashSales.cashSalesPaise,
          upiSalesPaise: result.upiSalesPaise,
          targetFloatPaise: input.targetFloatPaise,
        },
      });

      // Finalizing an old day shifts the openings of every later
      // finalized day; those must be re-saved by hand.
      if (input.finalize) {
        await flagReconciliationsFrom(
          client,
          addDaysISO(input.date, 1),
          "An earlier day was closed or corrected",
        );
      }
    });
  } catch (error) {
    if (error instanceof FinancialDataError) {
      return { ok: false, error: error.message };
    }
    console.error("saveReconciliation failed", error);
    return { ok: false, error: "Could not save the day. Try again." };
  }

  return { ok: true, status, result };
}

/**
 * Keeps the two ledger rows a finalized day owns in step with its
 * numbers: `cash_sale` (drawer) and `upi_sale` (bank). A negative cash
 * sale posts as an outflow so the ledger still matches the physical
 * count; the day itself is stored as negative and flagged for review.
 */
async function syncPostedSales(
  client: PoolClient,
  input: {
    reconciliationId: string;
    date: string;
    cashSalesPaise: Paise;
    upiSalesPaise: Paise;
  },
): Promise<void> {
  const postings: {
    movementType: "cash_sale" | "upi_sale";
    /** Signed: a negative cash sale is a shortfall, not revenue. */
    amountPaise: Paise;
    account: "drawer" | "upi";
    description: string;
    negativeDescription: string;
  }[] = [
    {
      movementType: "cash_sale",
      amountPaise: input.cashSalesPaise,
      account: "drawer",
      description: "Cash sales (counted)",
      negativeDescription: "Cash shortfall (count below expected)",
    },
    {
      movementType: "upi_sale",
      amountPaise: input.upiSalesPaise,
      account: "upi",
      description: "UPI sales",
      negativeDescription: "UPI correction",
    },
  ];

  for (const posting of postings) {
    const existing = await client.query<{ id: string }>(
      `select id from cash_movements
       where reference_type = 'reconciliation'
         and reference_id = $1
         and movement_type = $2
         and reversal_of is null`,
      [input.reconciliationId, posting.movementType],
    );

    // A day re-saved with zero sales owns no posting for that type.
    // The row is a derived projection, not the source record, so it is
    // removed with an audit trail rather than left stale.
    if (posting.amountPaise === 0) {
      if (existing.rows[0]) {
        await client.query(`delete from cash_movements where id = $1`, [
          existing.rows[0].id,
        ]);
        await writeAudit(client, {
          entityType: "reconciliation",
          entityId: input.reconciliationId,
          action: "remove_posting",
          before: { movementType: posting.movementType },
          reason: "Sales corrected to zero",
        });
      }
      continue;
    }

    const isNegative = posting.amountPaise < 0;
    const amount = paiseToDb(Math.abs(posting.amountPaise));
    const direction = isNegative ? "out" : "in";
    const description = isNegative
      ? posting.negativeDescription
      : posting.description;

    if (existing.rows[0]) {
      await client.query(
        `update cash_movements
         set amount = $1, movement_date = $2, description = $3,
             direction = $4, updated_at = now()
         where id = $5`,
        [amount, input.date, description, direction, existing.rows[0].id],
      );
    } else {
      await insertMovement(client, {
        movementDate: input.date,
        movementType: posting.movementType,
        amountPaise: Math.abs(posting.amountPaise),
        description,
        referenceType: "reconciliation",
        referenceId: input.reconciliationId,
        account: posting.account,
        direction,
      });
    }
  }
}

/**
 * The surplus move after a day is closed: drawer → CIH, recorded after
 * the count. It updates the day's stored closing figures directly and
 * never counts as sales or expenses.
 */
export async function transferSurplusToCih(input: {
  date: string;
  amountPaise: Paise;
  clientRequestId: string;
  description?: string;
}): Promise<MutationResult> {
  const amount = assertNonNegative(input.amountPaise, "surplus amount");
  if (amount === 0) {
    return { ok: false, error: "The transfer must be more than zero." };
  }

  try {
    return await transaction(async (client: PoolClient) => {
      const rows = await client.query<ReconciliationDbRow>(
        `select ${RECONCILIATION_COLUMNS}
         from daily_cash_reconciliations
         where business_date = $1 for update`,
        [input.date],
      );
      const record = rows.rows[0];
      if (!record) {
        return { ok: false as const, error: "Close the day before transferring its surplus." };
      }
      if (!record.finalized_at) {
        return {
          ok: false as const,
          error: "Finalize the day before moving its surplus to CIH.",
        };
      }

      const closingDrawer = dbToPaise(record.closing_drawer) ?? 0;
      if (amount > closingDrawer) {
        return {
          ok: false as const,
          error: "The transfer is more than the cash left in the drawer.",
        };
      }

      await insertMovement(client, {
        movementDate: input.date,
        movementType: "transfer",
        amountPaise: amount,
        description: input.description?.trim() || "Surplus moved to CIH",
        referenceType: "reconciliation",
        referenceId: record.id,
        sourceAccount: "drawer",
        destinationAccount: "cih",
        isPostClose: true,
        clientRequestId: input.clientRequestId,
      });

      const targetFloat = dbToPaise(record.target_float) ?? 0;
      const newClosingDrawer = closingDrawer - amount;
      const newClosingCih = (dbToPaise(record.closing_cih) ?? 0) + amount;
      const difference = newClosingDrawer - targetFloat;

      await client.query(
        `update daily_cash_reconciliations
         set closing_drawer = $1,
             closing_cih = $2,
             suggested_surplus = $3,
             shortfall = $4,
             updated_at = now()
         where id = $5`,
        [
          paiseToDb(newClosingDrawer),
          paiseToDb(newClosingCih),
          paiseToDb(Math.max(0, difference)),
          paiseToDb(Math.max(0, -difference)),
          record.id,
        ],
      );

      await writeAudit(client, {
        entityType: "reconciliation",
        entityId: record.id,
        action: "surplus_transfer",
        after: {
          date: input.date,
          amountPaise: amount,
          closingDrawerPaise: newClosingDrawer,
          closingCihPaise: newClosingCih,
        },
      });

      // A surplus move on a past day changes every later opening balance,
      // so those days need to be re-saved by hand.
      await flagReconciliationsFrom(
        client,
        addDaysISO(input.date, 1),
        "A surplus transfer changed the CIH balance",
      );

      return { ok: true as const };
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "23505"
    ) {
      return { ok: false, error: "That transfer was already saved once." };
    }
    console.error("transferSurplusToCih failed", error);
    return { ok: false, error: "Could not save the transfer. Try again." };
  }
}

export interface SalesSeriesPoint {
  date: string;
  status: ReconciliationStatus;
  cashSalesPaise: Paise;
  upiSalesPaise: Paise;
  totalSalesPaise: Paise;
}

export async function getSalesSeries(
  fromDate: string,
  toDate: string,
): Promise<SalesSeriesPoint[]> {
  const rows = await query<{
    business_date: Date;
    status: ReconciliationStatus;
    cash_sales: string;
    upi_sales: string;
  }>(
    `select business_date, status, cash_sales, upi_sales
     from daily_cash_reconciliations
     where business_date >= $1 and business_date <= $2
     order by business_date`,
    [fromDate, toDate],
  );

  return rows.map((row) => {
    const cashSales = dbToPaise(row.cash_sales) ?? 0;
    const upiSales = dbToPaise(row.upi_sales) ?? 0;
    return {
      date: isoDate(row.business_date),
      status: row.status,
      cashSalesPaise: cashSales,
      upiSalesPaise: upiSales,
      totalSalesPaise: cashSales + upiSales,
    };
  });
}

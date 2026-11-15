import {
  groupAmountsByCategory,
  type CategoryTotal,
  type Paise,
} from "@/lib/accounting";
import { query } from "@/lib/db";
import { dbToPaise } from "@/lib/money";
import {
  addDaysISO,
  monthKeyOf,
  nextMonthKey,
  previousMonthKey,
  startOfMonthISO,
  todayISO,
} from "@/lib/dates";

import { getVendorOutstanding, type VendorOutstandingRow } from "./vendors";

export interface DailySeriesPoint {
  date: string;
  cashSalesPaise: Paise;
  upiSalesPaise: Paise;
  expensesIncurredPaise: Paise;
}

export interface CihSeriesPoint {
  date: string;
  closingCihPaise: Paise;
}

export interface MonthlyReport {
  monthKey: string;
  previousMonthKey: string;
  nextMonthKey: string;
  isCurrentMonth: boolean;
  daysReconciled: number;
  daysNeedsReview: number;
  cashSalesPaise: Paise;
  upiSalesPaise: Paise;
  totalSalesPaise: Paise;
  expensesIncurredPaise: Paise;
  expensesPaidPaise: Paise;
  unpaidExpensesPaise: Paise;
  creditPurchasesPaise: Paise;
  vendorPaymentsPaise: Paise;
  categoryTotals: (CategoryTotal & { name: string })[];
  vendorOutstanding: VendorOutstandingRow[];
  totalOutstandingPaise: Paise;
  dailySeries: DailySeriesPoint[];
  cihSeries: CihSeriesPoint[];
}

function endOfMonthISO(monthKey: string): string {
  return addDaysISO(nextMonthKey(monthKey) + "-01", -1);
}

/**
 * A `date` column comes back as "YYYY-MM-DD" (see the type parser in
 * db.ts). Older code paths may still hand over a Date, so both are
 * accepted and neither is pushed through a timezone.
 */
function isoDate(value: Date | string): string {
  return typeof value === "string" ? value : value.toISOString().slice(0, 10);
}

export async function getMonthlyReport(
  monthKeyInput?: string,
): Promise<MonthlyReport> {
  const monthKey = /^[0-9]{4}-[0-9]{2}$/.test(monthKeyInput ?? "")
    ? (monthKeyInput as string)
    : monthKeyOf(todayISO());

  const from = startOfMonthISO(`${monthKey}-01`);
  const to = endOfMonthISO(monthKey);

  const [
    salesRows,
    expensesIncurred,
    expensesPaid,
    unpaidRows,
    purchaseRows,
    paymentRows,
    categoryRows,
    outstanding,
  ] = await Promise.all([
    query<{
      status: string;
      cash_sales: string;
      upi_sales: string;
      count: string;
    }>(
      `select status,
              coalesce(sum(cash_sales), 0) as cash_sales,
              coalesce(sum(upi_sales), 0) as upi_sales,
              count(*) as count
       from daily_cash_reconciliations
       where business_date >= $1 and business_date <= $2
       group by status`,
      [from, to],
    ),
    query<{ total: string }>(
      `select coalesce(sum(amount), 0) as total
       from expenses
       where expense_date >= $1 and expense_date <= $2 and voided_at is null`,
      [from, to],
    ),
    query<{ total: string }>(
      `select coalesce(sum(amount), 0) as total
       from expenses
       where paid_on >= $1 and paid_on <= $2
         and status = 'paid' and voided_at is null`,
      [from, to],
    ),
    query<{ total: string }>(
      `select coalesce(sum(amount), 0) as total
       from expenses
       where status = 'unpaid' and voided_at is null`,
    ),
    query<{ total: string }>(
      `select coalesce(sum(amount), 0) as total
       from vendor_purchases
       where purchase_date >= $1 and purchase_date <= $2 and voided_at is null`,
      [from, to],
    ),
    query<{ total: string }>(
      `select coalesce(sum(amount), 0) as total
       from vendor_payments
       where payment_date >= $1 and payment_date <= $2 and voided_at is null`,
      [from, to],
    ),
    query<{ category_id: string; name: string; amount: string }>(
      `select e.category_id, c.name, e.amount
       from expenses e
       join expense_categories c on c.id = e.category_id
       where e.expense_date >= $1 and e.expense_date <= $2 and e.voided_at is null
       order by e.category_id`,
      [from, to],
    ),
    getVendorOutstanding(),
  ]);

  let cashSales = 0;
  let upiSales = 0;
  let daysReconciled = 0;
  let daysNeedsReview = 0;
  for (const row of salesRows) {
    const rowCash = dbToPaise(row.cash_sales) ?? 0;
    const rowUpi = dbToPaise(row.upi_sales) ?? 0;
    if (row.status === "needs_review") {
      daysNeedsReview += Number(row.count);
      continue;
    }
    if (row.status !== "reconciled") continue;
    daysReconciled += Number(row.count);
    cashSales += rowCash;
    upiSales += rowUpi;
  }

  const categoryTotals = groupAmountsByCategory(
    categoryRows.map((row) => ({
      categoryId: row.category_id,
      amountPaise: dbToPaise(row.amount) ?? 0,
    })),
  ).map((total) => ({
    ...total,
    name:
      categoryRows.find((row) => row.category_id === total.categoryId)?.name ??
      "Unknown",
  }));

  const salesByDate = new Map<string, { cash: Paise; upi: Paise }>();
  {
    const rows = await query<{
      business_date: Date | string;
      cash_sales: string;
      upi_sales: string;
      status: string;
    }>(
      `select business_date, cash_sales, upi_sales, status
       from daily_cash_reconciliations
       where business_date >= $1 and business_date <= $2
       order by business_date`,
      [from, to],
    );
    for (const row of rows) {
      const date = isoDate(row.business_date);
      if (row.status !== "reconciled") {
        salesByDate.set(date, { cash: 0, upi: 0 });
        continue;
      }
      salesByDate.set(date, {
        cash: dbToPaise(row.cash_sales) ?? 0,
        upi: dbToPaise(row.upi_sales) ?? 0,
      });
    }
  }

  const expensesByDate = new Map<string, Paise>();
  {
    const rows = await query<{ expense_date: Date | string; amount: string }>(
      `select expense_date, amount
       from expenses
       where expense_date >= $1 and expense_date <= $2 and voided_at is null`,
      [from, to],
    );
    for (const row of rows) {
      const date = isoDate(row.expense_date);
      expensesByDate.set(
        date,
        (expensesByDate.get(date) ?? 0) + (dbToPaise(row.amount) ?? 0),
      );
    }
  }

  const cihSeries: CihSeriesPoint[] = [];
  {
    const rows = await query<{
      business_date: Date | string;
      closing_cih: string;
    }>(
      `select business_date, closing_cih
       from daily_cash_reconciliations
       where business_date >= $1 and business_date <= $2 and status = 'reconciled'
       order by business_date`,
      [from, to],
    );
    for (const row of rows) {
      cihSeries.push({
        date: isoDate(row.business_date),
        closingCihPaise: dbToPaise(row.closing_cih) ?? 0,
      });
    }
  }

  const dailySeries: DailySeriesPoint[] = [];
  const currentMonth = monthKeyOf(todayISO());
  const rangeEnd = monthKey === currentMonth ? todayISO() : to;
  for (
    let date = from;
    date <= rangeEnd;
    date = addDaysISO(date, 1)
  ) {
    const sales = salesByDate.get(date);
    dailySeries.push({
      date,
      cashSalesPaise: sales?.cash ?? 0,
      upiSalesPaise: sales?.upi ?? 0,
      expensesIncurredPaise: expensesByDate.get(date) ?? 0,
    });
  }

  return {
    monthKey,
    previousMonthKey: previousMonthKey(monthKey),
    nextMonthKey: monthKey === currentMonth ? "" : nextMonthKey(monthKey),
    isCurrentMonth: monthKey === currentMonth,
    daysReconciled,
    daysNeedsReview,
    cashSalesPaise: cashSales,
    upiSalesPaise: upiSales,
    totalSalesPaise: cashSales + upiSales,
    expensesIncurredPaise: dbToPaise(expensesIncurred[0]?.total) ?? 0,
    expensesPaidPaise: dbToPaise(expensesPaid[0]?.total) ?? 0,
    unpaidExpensesPaise: dbToPaise(unpaidRows[0]?.total) ?? 0,
    creditPurchasesPaise: dbToPaise(purchaseRows[0]?.total) ?? 0,
    vendorPaymentsPaise: dbToPaise(paymentRows[0]?.total) ?? 0,
    categoryTotals,
    vendorOutstanding: outstanding.byVendor,
    totalOutstandingPaise: outstanding.totalPaise,
    dailySeries,
    cihSeries,
  };
}

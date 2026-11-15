import type { AccountBalances, Paise } from "@/lib/accounting";
import { query } from "@/lib/db";
import { todayISO, addDaysISO } from "@/lib/dates";

import { getBalancesThrough } from "./accounts";
import { getVendorOutstanding } from "./vendors";
import { getReconciliation, getDayAggregate, getSalesSeries, type DayAggregate, type ReconciliationRecord } from "./reconciliations";
import { isConfigured } from "./settings";

export interface DashboardData {
  today: string;
  configured: boolean;
  balances: AccountBalances | null;
  todayRecord: ReconciliationRecord | null;
  todayAggregate: DayAggregate;
  todayPaidExpensesPaise: Paise;
  vendorOutstandingTotalPaise: Paise;
  recentSales: {
    date: string;
    cashSalesPaise: Paise;
    upiSalesPaise: Paise;
    totalSalesPaise: Paise;
    status: string;
  }[];
  needsReviewCount: number;
}

export async function getDashboardData(): Promise<DashboardData> {
  const today = todayISO();

  const [configured, balances, todayRecord, aggregate, outstanding] =
    await Promise.all([
      isConfigured(),
      getBalancesThrough(today),
      getReconciliation(today),
      getDayAggregate(today),
      getVendorOutstanding(),
    ]);

  const recentSales = await getSalesSeries(
    addDaysISO(today, -13),
    today,
  );

  const needsReviewRows = await query<{ count: string }>(
    `select count(*) as count from daily_cash_reconciliations where status = 'needs_review'`,
  );

  return {
    today,
    configured,
    balances,
    todayRecord,
    todayAggregate: aggregate,
    todayPaidExpensesPaise:
      aggregate.drawerExpensesPaise + aggregate.cihExpensesPaise,
    vendorOutstandingTotalPaise: outstanding.totalPaise,
    recentSales,
    needsReviewCount: Number(needsReviewRows[0]?.count ?? 0),
  };
}

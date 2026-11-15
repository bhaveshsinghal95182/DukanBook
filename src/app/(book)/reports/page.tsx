import type { Metadata } from "next";
import Link from "next/link";

import {
  Badge,
  Card,
  Empty,
  Page,
  PageHeader,
  RowLink,
  SectionTitle,
  Stat,
  secondaryButtonClass,
} from "@/components/ui";
import { requireSession } from "@/lib/auth";
import {
  listDailyExpensesInRange,
  summariseDailyExpenses,
  type DailyExpenseRow,
} from "@/lib/data/daily-expenses";
import {
  listReconciliations,
  type ReconciliationRecord,
} from "@/lib/data/reconciliations";
import {
  addDaysISO,
  formatMonth,
  formatShortDate,
  monthKeyOf,
  nextMonthKey,
  previousMonthKey,
  startOfMonthISO,
  todayISO,
} from "@/lib/dates";
import { formatPaise } from "@/lib/money";

export const metadata: Metadata = { title: "Reports" };

type PageProps = {
  searchParams: Promise<{ month?: string }>;
};

type DayBlock = {
  date: string;
  record: ReconciliationRecord | null;
  expenses: DailyExpenseRow[];
};

export default async function ReportsPage({ searchParams }: PageProps) {
  await requireSession();

  const { month } = await searchParams;
  const currentMonth = monthKeyOf(todayISO());
  const monthKey = /^[0-9]{4}-[0-9]{2}$/.test(month ?? "")
    ? (month as string)
    : currentMonth;

  const from = startOfMonthISO(`${monthKey}-01`);
  const to = addDaysISO(`${nextMonthKey(monthKey)}-01`, -1);
  const next = monthKey === currentMonth ? null : nextMonthKey(monthKey);

  const [records, byCategory, expenses] = await Promise.all([
    listReconciliations(400),
    summariseDailyExpenses(from, to),
    listDailyExpensesInRange(from, to),
  ]);

  const days = records.filter(
    (record) => record.businessDate.slice(0, 7) === monthKey,
  );
  const latest = days[0] ?? null;
  const monthSales = days.reduce((sum, day) => sum + day.salesPaise, 0);
  const monthExpenses = byCategory.reduce(
    (sum, row) => sum + row.totalPaise,
    0,
  );
  const biggestCategory = byCategory[0]?.totalPaise ?? 0;

  const expensesByDate = new Map<string, DailyExpenseRow[]>();
  for (const expense of expenses) {
    const list = expensesByDate.get(expense.businessDate) ?? [];
    list.push(expense);
    expensesByDate.set(expense.businessDate, list);
  }

  const recordByDate = new Map(days.map((day) => [day.businessDate, day]));
  const dates = [...new Set([...recordByDate.keys(), ...expensesByDate.keys()])]
    .sort()
    .reverse();

  const blocks: DayBlock[] = dates.map((date) => ({
    date,
    record: recordByDate.get(date) ?? null,
    expenses: expensesByDate.get(date) ?? [],
  }));

  return (
    <Page wide>
      <PageHeader
        eyebrow="Month by month"
        title={formatMonth(`${monthKey}-01`)}
        description="Sales, expenses and the cash in hand, day by day."
        actions={
          <>
            <Link
              href={`/reports?month=${previousMonthKey(monthKey)}`}
              prefetch={false}
              className={secondaryButtonClass}
            >
              ← Previous
            </Link>
            {next ? (
              <Link
                href={`/reports?month=${next}`}
                prefetch={false}
                className={secondaryButtonClass}
              >
                Next →
              </Link>
            ) : null}
          </>
        }
      />

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <Stat
            label="Sales this month"
            value={formatPaise(monthSales)}
            hint={`${days.length} ${days.length === 1 ? "day" : "days"} saved`}
            size="lg"
          />
        </Card>
        <Card>
          <Stat
            label="Expenses this month"
            value={formatPaise(monthExpenses)}
            hint={
              byCategory.length > 0
                ? `biggest ${byCategory[0].categoryName}`
                : "nothing yet"
            }
            size="lg"
          />
        </Card>
        <Card>
          <Stat
            label="Latest CIH3"
            value={latest ? formatPaise(latest.cih3Paise) : "—"}
            hint={latest ? formatShortDate(latest.businessDate) : "no day saved"}
            tone="amber"
            size="lg"
          />
        </Card>
        <Card>
          <Stat
            label="Latest closing drawer"
            value={latest ? formatPaise(latest.closingDrawerPaise) : "—"}
            hint="counted at close"
            size="lg"
          />
        </Card>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.1fr]">
        <Card>
          <SectionTitle right={formatPaise(monthExpenses)}>
            Expenses by category
          </SectionTitle>

          {byCategory.length === 0 ? (
            <p className="py-4 text-sm text-muted">
              No expenses entered in this month.
            </p>
          ) : (
            <div className="mt-2">
              {byCategory.map((row) => (
                <div
                  key={row.categoryName}
                  className="border-b border-line/60 py-2.5 last:border-b-0"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate text-sm">
                      {row.categoryName}
                    </p>
                    <p className="shrink-0 text-sm tabular-nums">
                      {formatPaise(row.totalPaise)}
                    </p>
                  </div>
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-ink/5">
                    <div
                      className="h-full rounded-full bg-amber"
                      style={{
                        width: `${Math.max(
                          4,
                          Math.round((row.totalPaise / biggestCategory) * 100),
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <SectionTitle right="Newest first">Daily drawer</SectionTitle>

          {blocks.length === 0 ? (
            <div className="mt-4">
              <Empty
                title="Nothing in this month"
                description="Save a day or add an expense and it will appear here."
              />
            </div>
          ) : (
            <div className="mt-2">
              {blocks.map((block) => {
                const dayExpenses = block.expenses.reduce(
                  (sum, expense) => sum + expense.amountPaise,
                  0,
                );
                const dayTotal =
                  block.record?.expensesPaise ?? dayExpenses;

                return (
                  <div
                    key={block.date}
                    className="border-b border-line/60 py-2.5 last:border-b-0"
                  >
                    <RowLink href={`/close/${block.date}`}>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-sm font-medium">
                          {formatShortDate(block.date)}
                          {block.record ? null : <Badge>Not closed</Badge>}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {block.record
                            ? `Closing ${formatPaise(
                                block.record.closingDrawerPaise,
                              )} · CIH3 ${formatPaise(block.record.cih3Paise)}`
                            : "Nothing saved for this day"}
                          {dayTotal > 0
                            ? ` · expenses ${formatPaise(dayTotal)}`
                            : ""}
                        </p>
                      </div>
                      <p className="shrink-0 text-[16px] tabular-nums">
                        {block.record ? formatPaise(block.record.salesPaise) : "—"}
                      </p>
                    </RowLink>

                    {block.expenses.length > 0 ? (
                      <ul className="mt-1.5 space-y-1 pl-3">
                        {block.expenses.map((expense) => (
                          <li
                            key={expense.id}
                            className="flex items-baseline justify-between gap-3 text-[12px] text-muted"
                          >
                            <span className="min-w-0 truncate">
                              {expense.categoryName}
                            </span>
                            <span className="shrink-0 tabular-nums">
                              {formatPaise(expense.amountPaise)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </Page>
  );
}

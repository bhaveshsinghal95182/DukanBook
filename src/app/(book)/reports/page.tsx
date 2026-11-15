import type { Metadata } from "next";
import Link from "next/link";

import {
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
import { summariseDailyExpenses } from "@/lib/data/daily-expenses";
import { listReconciliations } from "@/lib/data/reconciliations";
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

export default async function ReportsPage({ searchParams }: PageProps) {
  await requireSession();

  const { month } = await searchParams;
  const currentMonth = monthKeyOf(todayISO());
  const monthKey = /^[0-9]{4}-[0-9]{2}$/.test(month ?? "")
    ? (month as string)
    : currentMonth;

  const records = await listReconciliations(400);
  const days = records.filter(
    (record) => record.businessDate.slice(0, 7) === monthKey,
  );
  const latest = days[0] ?? null;
  const monthSales = days.reduce((sum, day) => sum + day.salesPaise, 0);
  const monthExpenses = days.reduce((sum, day) => sum + day.expensesPaise, 0);
  const next = monthKey === currentMonth ? null : nextMonthKey(monthKey);
  const byCategory = await summariseDailyExpenses(
    startOfMonthISO(`${monthKey}-01`),
    addDaysISO(`${nextMonthKey(monthKey)}-01`, -1),
  );
  const biggestCategory = byCategory[0]?.totalPaise ?? 0;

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
            label="Days saved"
            value={String(days.length)}
            hint={days.length === 1 ? "one day" : "days in this month"}
            size="lg"
          />
        </Card>
        <Card>
          <Stat
            label="Latest closing drawer"
            value={latest ? formatPaise(latest.closingDrawerPaise) : "—"}
            size="lg"
          />
        </Card>
        <Card>
          <Stat
            label="Sales this month"
            value={formatPaise(monthSales)}
            hint={`expenses ${formatPaise(monthExpenses)}`}
            size="lg"
          />
        </Card>
        <Card>
          <Stat
            label="Latest CIH3"
            value={latest ? formatPaise(latest.cih3Paise) : "—"}
            tone="amber"
            hint="Total cash in hand"
            size="lg"
          />
        </Card>
      </div>

      <Card className="mt-5">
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
                  <p className="min-w-0 truncate text-sm">{row.categoryName}</p>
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

      <Card className="mt-5">
        <SectionTitle right="Newest first">Daily drawer</SectionTitle>

        {days.length === 0 ? (
          <div className="mt-4">
            <Empty
              title="No days in this month"
              description="Save a day and it will appear here."
            />
          </div>
        ) : (
          <div className="mt-2">
            {days.map((day) => (
              <RowLink key={day.id} href={`/close/${day.businessDate}`}>
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {formatShortDate(day.businessDate)}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    Closing {formatPaise(day.closingDrawerPaise)} · CIH3{" "}
                    {formatPaise(day.cih3Paise)} · expenses{" "}
                    {formatPaise(day.expensesPaise)}
                  </p>
                </div>
                <p className="shrink-0 text-[17px] tabular-nums">
                  {formatPaise(day.salesPaise)}
                </p>
              </RowLink>
            ))}
          </div>
        )}
      </Card>
    </Page>
  );
}

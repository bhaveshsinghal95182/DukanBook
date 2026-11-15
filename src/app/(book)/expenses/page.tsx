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
import {
  listDailyExpensesInRange,
  summariseDailyExpenses,
} from "@/lib/data/daily-expenses";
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

export const metadata: Metadata = { title: "Expenses" };

type PageProps = {
  searchParams: Promise<{ month?: string }>;
};

export default async function ExpensesPage({ searchParams }: PageProps) {
  await requireSession();

  const today = todayISO();
  const { month } = await searchParams;
  const currentMonth = monthKeyOf(today);
  const monthKey = /^[0-9]{4}-[0-9]{2}$/.test(month ?? "")
    ? (month as string)
    : currentMonth;

  const from = startOfMonthISO(`${monthKey}-01`);
  const monthEnd = addDaysISO(`${nextMonthKey(monthKey)}-01`, -1);
  const to = monthKey === currentMonth && monthEnd > today ? today : monthEnd;
  const next = monthKey === currentMonth ? null : nextMonthKey(monthKey);

  const [expenses, byCategory] = await Promise.all([
    listDailyExpensesInRange(from, to),
    summariseDailyExpenses(from, to),
  ]);

  const total = expenses.reduce((sum, expense) => sum + expense.amountPaise, 0);
  const top = byCategory[0] ?? null;

  const groups: { date: string; items: typeof expenses }[] = [];
  for (const expense of expenses) {
    const last = groups[groups.length - 1];
    if (last && last.date === expense.businessDate) last.items.push(expense);
    else groups.push({ date: expense.businessDate, items: [expense] });
  }

  return (
    <Page>
      <PageHeader
        eyebrow={formatMonth(`${monthKey}-01`)}
        title="Expenses"
        description="Every day's spending, from the same rows the close page uses."
        actions={
          <>
            <Link
              href={`/expenses?month=${previousMonthKey(monthKey)}`}
              prefetch={false}
              className={secondaryButtonClass}
            >
              ← Previous
            </Link>
            {next ? (
              <Link
                href={`/expenses?month=${next}`}
                prefetch={false}
                className={secondaryButtonClass}
              >
                Next →
              </Link>
            ) : null}
          </>
        }
      />

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <Card>
          <Stat
            label="Spent this month"
            value={formatPaise(total)}
            hint={`${expenses.length} ${expenses.length === 1 ? "entry" : "entries"}`}
            size="lg"
          />
        </Card>
        <Card>
          <Stat
            label="Biggest category"
            value={top ? top.categoryName : "—"}
            hint={top ? formatPaise(top.totalPaise) : "nothing yet"}
            size="lg"
          />
        </Card>
        <Card>
          <Stat
            label="Days with expenses"
            value={String(groups.length)}
            hint="of the month so far"
            size="lg"
          />
        </Card>
      </div>

      {byCategory.length > 0 ? (
        <Card className="mt-5">
          <SectionTitle right={formatPaise(total)}>By category</SectionTitle>
          <div className="mt-2">
            {byCategory.map((row) => (
              <div
                key={row.categoryName}
                className="flex items-baseline justify-between gap-3 border-b border-line/60 py-2 last:border-b-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{row.categoryName}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {row.count} {row.count === 1 ? "entry" : "entries"}
                  </p>
                </div>
                <p className="shrink-0 text-sm tabular-nums">
                  {formatPaise(row.totalPaise)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <div className="mt-6">
        {expenses.length === 0 ? (
          <Empty
            title="No expenses this month"
            description="Expenses are added on the day they were paid, from that day's close page."
          >
            <Link href={`/close/${today}`} className={secondaryButtonClass}>
              Open today&apos;s close
            </Link>
          </Empty>
        ) : (
          groups.map((group) => (
            <section key={group.date} className="mt-6 first:mt-0">
              <Link
                href={`/close/${group.date}`}
                prefetch={false}
                className="flex items-baseline justify-between gap-3 border-b border-ink/15 pb-1.5 hover:border-ink/40"
              >
                <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
                  {formatShortDate(group.date)}
                </h2>
                <span className="text-[11px] tabular-nums text-muted">
                  {formatPaise(
                    group.items.reduce((sum, item) => sum + item.amountPaise, 0),
                  )}
                </span>
              </Link>

              <div>
                {group.items.map((expense) => (
                  <RowLink
                    key={expense.id}
                    href={`/close/${expense.businessDate}`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {expense.categoryName}
                      </p>
                      {expense.description && expense.description !== expense.categoryName ? (
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {expense.description}
                        </p>
                      ) : null}
                    </div>
                    <p className="shrink-0 text-[16px] tabular-nums">
                      {formatPaise(expense.amountPaise)}
                    </p>
                  </RowLink>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </Page>
  );
}
